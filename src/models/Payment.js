import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
  razorpayOrderId: { type: String, unique: true, sparse: true },
  razorpayPaymentId: { type: String, unique: true, sparse: true },
  amount: { type: Number, required: true }, // in paise
  currency: { type: String, default: "INR" },
  purpose: { type: String, enum: ["ANNUAL", "MONTHLY"], required: true },
  status: { type: String, enum: ["CREATED", "PAID", "FAILED"], default: "CREATED" },
  method: String,
  paidAt: Date
}, { timestamps: true });

export default mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
