import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/auth.js";
import customerRoutes from "./routes/customers.js";
import paymentRoutes from "./routes/payments.js";
import webhookRoutes from "./routes/webhook.js";
import { sendMonthlyReminders } from "./jobs/reminders.js";

const app = express();

// Vercel sits behind a proxy; without this express-rate-limit throws on X-Forwarded-For.
app.set("trust proxy", 1);
app.use(helmet());

// Accepts "https://site.vercel.app", with quotes, spaces, a trailing slash or a path, and keeps only the origin.
const toOrigin = (value) => {
  const cleaned = value.trim().replace(/^["']|["']$/g, "");
  try { return new URL(cleaned).origin; } catch { return cleaned.replace(/\/+$/, ""); }
};
const allowed = (process.env.CLIENT_URL || "http://localhost:5173").split(",").map(toOrigin).filter(Boolean);
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowed.includes(origin)),
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

// Shows which variables are loaded (true/false only, never the values) to make Vercel setup problems easy to spot.
const ENV_NAMES = ["MONGODB_URI", "JWT_SECRET", "CLIENT_URL", "OTP_MODE", "NODE_ENV", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"];
const health = (_req, res) => res.json({
  status: "ok", app: "HPTC Solar API", allowedOrigins: allowed,
  vercelEnv: process.env.VERCEL_ENV || "local",
  envLoaded: Object.fromEntries(ENV_NAMES.map((k) => [k, Boolean(process.env[k])]))
});
app.get("/", health);
app.get("/api/health", health);

// Connect to MongoDB lazily per request (required for serverless).
app.use("/api", async (_req, res, next) => {
  try { await connectDB(); next(); }
  catch (error) {
    console.error("MongoDB connection failed:", error.message);
    const reason = String(error.message || "").replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, "[uri hidden]").slice(0, 300);
    res.status(503).json({ success: false, message: "Database unavailable. Check MONGODB_URI and Atlas network access.", reason });
  }
});

// Razorpay webhook needs the raw body for signature verification, so it is mounted BEFORE express.json().
app.use("/api/payments/webhook", express.raw({ type: "*/*", limit: "100kb" }), webhookRoutes);
app.use(express.json({ limit: "20kb" }));

app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false }), authRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/payments", paymentRoutes);

// Vercel Cron calls this on the 1st of every month (see vercel.json). It sends CRON_SECRET automatically.
app.get("/api/cron/reminders", async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`)
    return res.status(401).json({ success: false, message: "Unauthorized" });
  try { res.json({ success: true, ...(await sendMonthlyReminders()) }); }
  catch (error) { console.error(error); res.status(500).json({ success: false, message: "Reminder job failed" }); }
});

app.use((_req, res) => res.status(404).json({ success: false, message: "Route not found" }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ success: false, message: err.status ? err.message : "Something went wrong on the server" });
});

export default app;
