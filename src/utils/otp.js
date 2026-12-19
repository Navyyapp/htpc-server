import crypto from "crypto";
import { isEmailMode, otpMode, sendMail } from "./mailer.js";
import { sendOtpSms } from "./sms.js";

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_MS = 30 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

export const generateOtp = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

export function hashOtp(mobile, purpose, otp) {
  return crypto.createHmac("sha256", process.env.JWT_SECRET)
    .update(`${mobile}|${purpose}|${otp}`).digest("hex");
}

export function otpMatches(mobile, purpose, otp, storedHash) {
  const a = Buffer.from(hashOtp(mobile, purpose, otp));
  const b = Buffer.from(String(storedHash || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function maskEmail(email = "") {
  const [user, domain] = email.split("@");
  if (!user || !domain) return "";
  return `${user.slice(0, 2)}${"*".repeat(Math.max(user.length - 2, 2))}@${domain}`;
}

export const isSmsMode = () => otpMode() === "sms";

/**
 * Delivers the OTP (no Twilio).
 *  - OTP_MODE=sms     -> real SMS to the mobile number via Fast2SMS (works on Vercel)
 *  - OTP_MODE=email   -> emailed to the customer (works on Vercel)
 *  - OTP_MODE=console -> printed in the server terminal (local testing only)
 * Returns { devOtp } only for local console mode so the form can auto-fill it.
 */
export async function deliverOtp({ mobile, email, otp }) {
  // FREE mode: the OTP is returned to the browser and shown on screen.
  if (otpMode() === "display") return { devOtp: otp };

  if (isSmsMode()) {
    await sendOtpSms(mobile, otp);
    return {};
  }

  if (isEmailMode()) {
    if (!email) throw new Error("No email address is registered for this account.");
    await sendMail({
      to: email,
      subject: "Your HPTC Solar login code",
      text: `Your HPTC Solar verification code is ${otp}. It is valid for 5 minutes. Do not share it with anyone.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px">
        <h2 style="color:#0876d1;margin:0 0 12px">HPTC Solar</h2>
        <p style="color:#444">Use this code to continue:</p>
        <p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:16px 0;color:#111">${otp}</p>
        <p style="color:#777;font-size:13px">Valid for 5 minutes. Never share this code with anyone.</p></div>`
    });
    return {};
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("OTP_MODE=console cannot be used in production. Set OTP_MODE=sms or email.");
  }
  console.log(`\n[HPTC OTP - ${otpMode()}] mobile ${mobile}  code: ${otp}\n`);
  return { devOtp: otp };
}
