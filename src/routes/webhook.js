import { Router } from "express";
import crypto from "crypto";
import Payment from "../models/Payment.js";
import { razorpayClient } from "../utils/razorpay.js";
import { markPaid } from "../utils/markPaid.js";

const router = Router();

// Mounted with express.raw() so the signature is checked against the exact bytes Razorpay sent.
router.post("/", async (req, res) => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signature) return res.status(400).send("Webhook not configured");

    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.rawBody || JSON.stringify(req.body || {}));
    const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");
    const a = Buffer.from(expected), b = Buffer.from(String(signature));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(400).send("Invalid signature");

    const event = JSON.parse(raw.toString("utf8"));
    const entity = event.payload?.payment?.entity;
    const orderId = entity?.order_id;
    const paymentId = entity?.id;

    if (orderId && paymentId) {
      const record = await Payment.findOne({ razorpayOrderId: orderId });
      if (record && record.status !== "PAID") {
        if (event.event === "payment.captured" || event.event === "order.paid") {
          const payment = await razorpayClient().payments.fetch(paymentId);
          if (payment.status === "captured" && payment.amount === record.amount) await markPaid(record, payment);
        } else if (event.event === "payment.failed") {
          await Payment.updateOne({ _id: record._id, status: "CREATED" }, { $set: { status: "FAILED", method: entity.method } });
        }
      }
    }
    res.json({ received: true });
  } catch (error) {
    console.error("Webhook error:", error.message);
    res.status(500).send("Webhook processing error");
  }
});

export default router;
