import mongoose from "mongoose";

const customerSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  mobile: { type: String, required: true, unique: true, index: true },
  email: { type: String, trim: true, lowercase: true, default: "" },
  address: { type: String, default: "" },

  light: {
    lightId: { type: String, default: "HPTC-SL-001" },
    model: { type: String, default: "HPTC Solar LED Street Light" },
    wattage: { type: String, default: "40W" },
    panel: { type: String, default: "80W Solar Panel" },
    battery: { type: String, default: "12.8V LiFePO4" },
    installationDate: { type: Date, default: Date.now },
    location: { type: String, default: "Customer location" }
  },

  plan: {
    annualPaid: { type: Boolean, default: false },
    annualPaidAt: Date,
    monthlyStartDate: Date,
    monthlyAmount: { type: Number, default: 200 },
    annualAmount: { type: Number, default: 2400 },
    nextDueDate: Date
  }
}, { timestamps: true });

export default mongoose.models.Customer || mongoose.model("Customer", customerSchema);
