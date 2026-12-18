import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "./config/db.js";
import Customer from "./models/Customer.js";
import Payment from "./models/Payment.js";

await connectDB();

// Demo customer only. Set SEED_EMAIL to your own email to receive OTPs when OTP_MODE=email.
const mobile = "9876543210";
const email = (process.env.SEED_EMAIL || "demo@example.com").toLowerCase();
let customer = await Customer.findOne({ mobile });

if (!customer) {
  const paidAt = new Date();
  paidAt.setMonth(paidAt.getMonth() - 1);
  const nextDue = new Date();

  customer = await Customer.create({
    name: "Demo Customer", mobile, email, address: "Warangal, Telangana",
    light: {
      lightId: "HPTC-SL-001", model: "HPTC Solar LED Street Light", wattage: "40W",
      panel: "80W Solar Panel", battery: "12.8V LiFePO4", location: "Demo installation site",
      installationDate: new Date("2026-01-15")
    },
    plan: { annualPaid: true, annualPaidAt: paidAt, monthlyStartDate: nextDue, nextDueDate: nextDue, annualAmount: 2400, monthlyAmount: 200 }
  });

  await Payment.create({
    customer: customer._id, amount: 240000, currency: "INR", purpose: "ANNUAL", status: "PAID",
    razorpayPaymentId: "demo_paid_annual_001", method: "demo", paidAt
  });
  console.log("Created demo customer and demo annual payment.");
} else {
  console.log("Demo customer already exists; nothing was overwritten.");
}

console.log("Demo mobile: 9876543210");
await mongoose.disconnect();
