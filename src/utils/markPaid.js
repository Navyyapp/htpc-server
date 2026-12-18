import Payment from "../models/Payment.js";
import Customer from "../models/Customer.js";

/**
 * Marks a payment PAID exactly once (safe if the browser verify call and the
 * Razorpay webhook arrive at the same time) and moves the customer's due date.
 */
export async function markPaid(record, payment) {
  const paidAt = new Date((payment.created_at || Math.floor(Date.now() / 1000)) * 1000);

  const updated = await Payment.findOneAndUpdate(
    { _id: record._id, status: { $ne: "PAID" } },
    { $set: { status: "PAID", razorpayPaymentId: payment.id, method: payment.method, paidAt } },
    { new: true }
  );
  if (!updated) return false; // already processed by the other path

  const customer = await Customer.findById(updated.customer);
  if (!customer) return true;

  if (updated.purpose === "ANNUAL") {
    const next = new Date(paidAt);
    next.setMonth(next.getMonth() + 1);
    customer.plan.annualPaid = true;
    customer.plan.annualPaidAt = paidAt;
    customer.plan.monthlyStartDate = next;
    customer.plan.nextDueDate = next;
  } else {
    const now = new Date();
    const base = customer.plan.nextDueDate && customer.plan.nextDueDate > now
      ? new Date(customer.plan.nextDueDate) : now;
    base.setMonth(base.getMonth() + 1);
    customer.plan.nextDueDate = base;
  }
  await customer.save();
  return true;
}
