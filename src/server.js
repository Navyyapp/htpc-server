// Local / always-on server (VS Code, Render, Railway...). Vercel uses api/index.js instead.
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { startReminderJob } from "./jobs/reminders.js";

const port = process.env.PORT || 5000;

for (const key of ["MONGODB_URI", "JWT_SECRET"]) {
  if (!process.env[key]) { console.error(`Missing ${key}. Copy .env.example to .env and fill it in.`); process.exit(1); }
}

connectDB()
  .then(() => {
    startReminderJob();
    app.listen(port, () => console.log(`HPTC API running on http://localhost:${port}`));
  })
  .catch((err) => { console.error("MongoDB connection failed:", err.message); process.exit(1); });
