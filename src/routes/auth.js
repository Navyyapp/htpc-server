import { Router } from "express";
import jwt from "jsonwebtoken";
import Customer from "../models/Customer.js";
import Otp from "../models/Otp.js";
import { asyncHandler } from "../middleware/auth.js";
import {
  OTP_MAX_ATTEMPTS, OTP_RESEND_MS, OTP_TTL_MS,
  deliverOtp, generateOtp, hashOtp, maskEmail, otpMatches
} from "../utils/otp.js";
import { isEmailMode, otpMode } from "../utils/mailer.js";
import { isSmsMode } from "../utils/otp.js";

const router = Router();

// Lets the website know how OTPs are delivered (whether email is required at signup).
router.get("/config", (_req, res) => res.json({ success: true, otpMode: otpMode(), emailRequired: isEmailMode() }));

const MOBILE_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const fail = (res, status, message) => res.status(status).json({ success: false, message });

const signToken = (customer) =>
  jwt.sign({ customerId: String(customer._id) }, process.env.JWT_SECRET, { expiresIn: "7d" });

const publicCustomer = (c) => ({ id: c._id, name: c.name, mobile: c.mobile, email: c.email || "" });

// Creates (or replaces) a pending OTP and delivers it.
async function issueOtp({ res, mobile, purpose, name, email }) {
  const existing = await Otp.findOne({ mobile, purpose });
  if (existing && Date.now() - existing.lastSentAt.getTime() < OTP_RESEND_MS) {
    const wait = Math.ceil((OTP_RESEND_MS - (Date.now() - existing.lastSentAt.getTime())) / 1000);
    return fail(res, 429, `Please wait ${wait} seconds before requesting another OTP.`);
  }

  const otp = generateOtp();
  await Otp.findOneAndUpdate(
    { mobile, purpose },
    {
      mobile, purpose, name, email, otpHash: hashOtp(mobile, purpose, otp), attempts: 0,
      expiresAt: new Date(Date.now() + OTP_TTL_MS), lastSentAt: new Date()
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  try {
    const { devOtp } = await deliverOtp({ mobile, email, otp });
    return res.json({
      success: true,
      message: otpMode() === "display" ? "Your OTP is shown below."
        : isSmsMode() ? `OTP sent by SMS to +91 ${mobile.slice(0, 2)}******${mobile.slice(-2)}`
          : isEmailMode() ? `OTP sent to ${maskEmail(email)}`
            : "OTP generated. Check the server terminal.",
      ...(devOtp ? { devOtp } : {})
    });
  } catch (error) {
    console.error("OTP delivery failed:", error.message);
    await Otp.deleteOne({ mobile, purpose });
    return res.status(502).json({ success: false, message: "We could not send the OTP right now. Please try again shortly.", reason: String(error.message || "").slice(0, 200) });
  }
}

// Checks the code. Returns the pending Otp row on success, or sends the error response and returns null.
async function checkOtp({ res, mobile, purpose, otp }) {
  const row = await Otp.findOne({ mobile, purpose });
  if (!row || row.expiresAt < new Date()) { fail(res, 400, "OTP expired. Please request a new one."); return null; }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    await Otp.deleteOne({ _id: row._id });
    fail(res, 429, "Too many wrong attempts. Please request a new OTP."); return null;
  }
  if (!otpMatches(mobile, purpose, otp, row.otpHash)) {
    row.attempts += 1; await row.save();
    fail(res, 400, "Incorrect OTP. Please try again."); return null;
  }
  await Otp.deleteOne({ _id: row._id });
  return row;
}

/* ---------------- SIGNUP ---------------- */

router.post("/signup/send-otp", asyncHandler(async (req, res) => {
  const name = String(req.body.name || "").trim();
  const mobile = String(req.body.mobile || "").replace(/\D/g, "");
  const email = String(req.body.email || "").trim().toLowerCase();

  if (name.length < 2 || name.length > 100) return fail(res, 400, "Please enter your full name.");
  if (!MOBILE_RE.test(mobile)) return fail(res, 400, "Enter a valid 10-digit Indian mobile number.");
  if (isEmailMode() ? !EMAIL_RE.test(email) : email && !EMAIL_RE.test(email))
    return fail(res, 400, "Enter a valid email address.");
  if (await Customer.exists({ mobile })) return fail(res, 409, "This mobile number is already registered. Please login.");

  return issueOtp({ res, mobile, purpose: "SIGNUP", name, email });
}));

router.post("/signup/verify-otp", asyncHandler(async (req, res) => {
  const mobile = String(req.body.mobile || "").replace(/\D/g, "");
  const otp = String(req.body.otp || "").trim();
  if (!MOBILE_RE.test(mobile) || !/^\d{6}$/.test(otp)) return fail(res, 400, "Enter the 6-digit OTP.");

  const row = await checkOtp({ res, mobile, purpose: "SIGNUP", otp });
  if (!row) return;

  try {
    const customer = await Customer.create({ name: row.name, mobile, email: row.email });
    return res.status(201).json({ success: true, token: signToken(customer), customer: publicCustomer(customer) });
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, "This mobile number is already registered. Please login.");
    throw error;
  }
}));

/* ---------------- LOGIN ---------------- */

router.post("/login/send-otp", asyncHandler(async (req, res) => {
  const mobile = String(req.body.mobile || "").replace(/\D/g, "");
  if (!MOBILE_RE.test(mobile)) return fail(res, 400, "Enter a valid 10-digit Indian mobile number.");

  const customer = await Customer.findOne({ mobile });
  if (!customer) return fail(res, 404, "Customer does not exist. Please create an account.");
  if (isEmailMode() && !customer.email)
    return fail(res, 400, "No email is saved for this account. Please contact HPTC to add your email.");

  return issueOtp({ res, mobile, purpose: "LOGIN", email: customer.email });
}));

router.post("/login/verify-otp", asyncHandler(async (req, res) => {
  const mobile = String(req.body.mobile || "").replace(/\D/g, "");
  const otp = String(req.body.otp || "").trim();
  if (!MOBILE_RE.test(mobile) || !/^\d{6}$/.test(otp)) return fail(res, 400, "Enter the 6-digit OTP.");

  const row = await checkOtp({ res, mobile, purpose: "LOGIN", otp });
  if (!row) return;

  const customer = await Customer.findOne({ mobile });
  if (!customer) return fail(res, 404, "Customer does not exist. Please create an account.");
  return res.json({ success: true, token: signToken(customer), customer: publicCustomer(customer) });
}));

export default router;
