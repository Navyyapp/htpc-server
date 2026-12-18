import { Router } from "express";
import Customer from "../models/Customer.js";
import Payment from "../models/Payment.js";
import { asyncHandler, requireAuth } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

router.get("/me", asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.user.customerId).lean();
  if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
  const paidCount = await Payment.countDocuments({ customer: customer._id, status: "PAID" });
  res.json({ success: true, customer, paidCount });
}));

export default router;
