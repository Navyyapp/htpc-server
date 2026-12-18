import { Router } from "express";
import crypto from "crypto";
import Payment from "../models/Payment.js";
import Customer from "../models/Customer.js";
import { asyncHandler, requireAuth } from "../middleware/auth.js";
import { razorpayClient } from "../utils/razorpay.js";
import { markPaid } from "../utils/markPaid.js";

const router = Router();
router.use(requireAuth);

const ANNUAL_PAISE = 240000; // Rs 2,400
const MONTHLY_PAISE = 20000; // Rs 200

router.get("/history", asyncHandler(async (req, res) => {
  const rows = await Payment.find({ customer: req.user.customerId }).sort({ createdAt: -1 }).lean();
  res.json(rows);
}));

router.post("/create-order", asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.user.customerId);
  if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });

  const purpose = req.body.purpose === "ANNUAL" ? "ANNUAL" : "MONTHLY";
  if (purpose === "ANNUAL" && customer.plan.annualPaid)
    return res.status(400).json({ success: false, message: "Annual payment is already recorded" });
  if (purpose === "MONTHLY" && !customer.plan.annualPaid)
    return res.status(400).json({ success: false, message: "Please complete the first-year payment first" });
  if (purpose === "MONTHLY" && customer.plan.nextDueDate && customer.plan.nextDueDate > new Date())
    return res.status(400).json({ success: false, message: `Your next monthly payment is due on ${customer.plan.nextDueDate.toLocaleDateString("en-IN")}` });

  const amount = purpose === "ANNUAL" ? ANNUAL_PAISE : MONTHLY_PAISE;

  // Razorpay rejects receipts longer than 40 characters, so keep this short.
  const receipt = `hptc_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;

  let order;
  try {
    order = await razorpayClient().orders.create({
      amount, currency: "INR", receipt,
      notes: { customerId: String(customer._id), purpose, lightId: customer.light.lightId }
    });
  } catch (error) {
    // Razorpay SDK errors look like { statusCode, error: { description } }
    const detail = error?.error?.description || error.message || "unknown error";
    console.error("Razorpay order creation failed:", detail);
    return res.status(502).json({ success: false, message: `Could not start payment: ${detail}` });
  }

  await Payment.create({ customer: customer._id, razorpayOrderId: order.id, amount, purpose, status: "CREATED" });
  res.json({
    success: true, orderId: order.id, amount, currency: "INR", purpose,
    keyId: process.env.RAZORPAY_KEY_ID,
    customer: { name: customer.name, mobile: customer.mobile, email: customer.email || "" }
  });
}));

router.post("/verify", asyncHandler(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature)
    return res.status(400).json({ success: false, message: "Missing payment verification fields" });

  const record = await Payment.findOne({ razorpayOrderId: razorpay_order_id, customer: req.user.customerId });
  if (!record) return res.status(404).json({ success: false, message: "Payment order not found" });
  if (record.status === "PAID") return res.json({ success: true, message: "Payment already recorded" });

  // 1. Verify the signature Razorpay produced with your secret.
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(razorpay_signature));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b))
    return res.status(400).json({ success: false, message: "Invalid payment signature" });

  // 2. Confirm amount/order with Razorpay itself.
  const rp = razorpayClient();
  let payment = await rp.payments.fetch(razorpay_payment_id);
  if (payment.order_id !== razorpay_order_id || payment.amount !== record.amount || payment.currency !== "INR")
    return res.status(400).json({ success: false, message: "Payment details do not match this order" });

  // 3. If your account has auto-capture off, capture it here.
  if (payment.status === "authorized") payment = await rp.payments.capture(payment.id, record.amount, "INR");
  if (payment.status !== "captured")
    return res.status(400).json({ success: false, message: `Payment is not successful (${payment.status})` });

  await markPaid(record, payment);
  res.json({ success: true, message: "Payment verified successfully", payment: { id: payment.id, amount: payment.amount, status: "PAID" } });
}));

export default router;
