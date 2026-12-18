import cron from "node-cron";
import Customer from "../models/Customer.js";
import { sendMail } from "../utils/mailer.js";

// Used by both the local cron (below) and the Vercel Cron endpoint (/api/cron/reminders).
export async function sendMonthlyReminders() {
  const today = new Date();
  const customers = await Customer.find({
    "plan.annualPaid": true,
    "plan.nextDueDate": { $lte: new Date(today.getFullYear(), today.getMonth(), 10) }
  });

  const link = process.env.CUSTOMER_PORTAL_URL || process.env.CLIENT_URL?.split(",")[0] || "http://localhost:5173";
  let sent = 0;

  for (const customer of customers) {
    const text = `Hello ${customer.name}, your HPTC solar street light payment of Rs. 200 is due. Pay securely: ${link}`;
    try {
      if (process.env.SMTP_HOST && customer.email) {
        await sendMail({ to: customer.email, subject: "HPTC Solar - monthly payment reminder", text });
        sent += 1;
      } else {
        console.log(`[reminder -> ${customer.mobile}] ${text}`);
      }
    } catch (error) {
      console.error(`Reminder failed for ${customer.mobile}:`, error.message);
    }
  }
  return { due: customers.length, sent };
}

// Local / always-on server only. On Vercel the cron in vercel.json calls the endpoint instead.
export function startReminderJob() {
  cron.schedule("0 9 1 * *", () => {
    sendMonthlyReminders().catch((e) => console.error("Reminder job failed:", e.message));
  }, { timezone: "Asia/Kolkata" });
}
