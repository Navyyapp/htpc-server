import mongoose from "mongoose";

// One pending OTP per mobile + purpose. MongoDB deletes expired rows automatically (TTL index).
const otpSchema = new mongoose.Schema({
  mobile: { type: String, required: true },
  purpose: { type: String, enum: ["LOGIN", "SIGNUP"], required: true },
  name: String,   // signup only
  email: String,  // address the code was sent to
  otpHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  lastSentAt: { type: Date, default: Date.now }
}, { timestamps: true });

otpSchema.index({ mobile: 1, purpose: 1 }, { unique: true });

export default mongoose.models.Otp || mongoose.model("Otp", otpSchema);
