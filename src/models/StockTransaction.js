import mongoose from "mongoose";

export const STOCK_TRANSACTION_TYPES = [
  "OPENING",
  "PURCHASE",
  "SALE",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "PURCHASE_REVERSAL",
  "SALE_REVERSAL",
];

const stockTransactionSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      index: true,
    },

    productName: { type: String, trim: true, default: "" },
    sku: { type: String, trim: true, uppercase: true, default: "" },

    type: {
      type: String,
      enum: STOCK_TRANSACTION_TYPES,
      required: true,
      index: true,
    },

    // Signed change: positive for stock in, negative for stock out.
    quantity: {
      type: Number,
      required: true,
    },

    balanceAfter: {
      type: Number,
      default: 0,
    },

    referenceType: {
      type: String,
      enum: ["PRODUCT", "PURCHASE", "SALE", "ADJUSTMENT", ""],
      default: "",
    },

    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    referenceNumber: { type: String, trim: true, default: "" },

    date: {
      type: String,
      required: true,
      index: true,
    },

    note: { type: String, trim: true, default: "" },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

stockTransactionSchema.index({ companyId: 1, productId: 1, createdAt: -1 });
stockTransactionSchema.index({ companyId: 1, referenceType: 1, referenceId: 1 });
stockTransactionSchema.index({ companyId: 1, date: 1 });

const StockTransaction =
  mongoose.models.StockTransaction ||
  mongoose.model("StockTransaction", stockTransactionSchema);

export default StockTransaction;
