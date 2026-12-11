import mongoose from "mongoose";

export const SALE_PAYMENT_STATUSES = ["Paid", "Partial", "Unpaid"];

export const SALE_PAYMENT_METHODS = [
  "Cash",
  "UPI",
  "Bank Transfer",
  "Card",
  "Cheque",
  "Other",
];

const saleItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },

    productName: { type: String, trim: true, default: "" },
    sku: { type: String, trim: true, uppercase: true, default: "" },
    unit: { type: String, trim: true, default: "Nos" },

    quantity: { type: Number, required: true, min: 0.001 },
    rate: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    gstPercentage: { type: Number, default: 0, min: 0, max: 100 },
    gstAmount: { type: Number, default: 0, min: 0 },
    total: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const saleSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },

    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      default: null,
    },

    customerName: { type: String, trim: true, default: "" },

    salesDate: {
      type: String,
      required: true,
      index: true,
    },

    items: {
      type: [saleItemSchema],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: "At least one product is required",
      },
    },

    subtotal: { type: Number, default: 0, min: 0 },
    discountTotal: { type: Number, default: 0, min: 0 },
    gstTotal: { type: Number, default: 0, min: 0 },
    grandTotal: { type: Number, default: 0, min: 0 },

    paidAmount: { type: Number, default: 0, min: 0 },
    balanceAmount: { type: Number, default: 0, min: 0 },

    paymentStatus: {
      type: String,
      enum: SALE_PAYMENT_STATUSES,
      default: "Unpaid",
      index: true,
    },

    paymentMethod: {
      type: String,
      enum: SALE_PAYMENT_METHODS,
      default: "Cash",
    },

    notes: { type: String, trim: true, default: "" },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

saleSchema.index({ companyId: 1, invoiceNumber: 1 }, { unique: true });
saleSchema.index({ companyId: 1, salesDate: -1 });
saleSchema.index({ companyId: 1, customerId: 1 });

const Sale = mongoose.models.Sale || mongoose.model("Sale", saleSchema);

export default Sale;
