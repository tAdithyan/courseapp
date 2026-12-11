
import mongoose from "mongoose";

const subscriptionSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    plan: {
      type: String,
      enum: ["FREE", "BASIC", "PREMIUM"],
      required: true,
    },

    billingCycle: {
      type: String,
      enum: ["MONTHLY", "QUARTERLY", "YEARLY"],
      default: "MONTHLY",
    },

    amount: {
      type: Number,
      required: true,
      min: 0,
    },

    currency: {
      type: String,
      default: "INR",
    },

    startDate: {
      type: Date,
      required: true,
    },

    endDate: {
      type: Date,
      required: true,
    },

    status: {
      type: String,
      enum: [
        "TRIAL",
        "ACTIVE",
        "EXPIRED",
        "CANCELLED",
        "PENDING",
      ],
      default: "PENDING",
    },

    paymentStatus: {
      type: String,
      enum: [
        "PENDING",
        "PAID",
        "FAILED",
        "REFUNDED",
      ],
      default: "PENDING",
    },

    paymentMethod: {
      type: String,
      enum: [
        "UPI",
        "CARD",
        "NET_BANKING",
        "CASH",
        "BANK_TRANSFER",
        "FREE",
      ],
      default: "FREE",
    },

    transactionId: {
      type: String,
      default: "",
      trim: true,
    },

    autoRenew: {
      type: Boolean,
      default: false,
    },

    cancelledAt: {
      type: Date,
      default: null,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    notes: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true }
);

// Useful for finding a company's subscription history
subscriptionSchema.index({
  companyId: 1,
  createdAt: -1,
});

// Find current subscriptions efficiently
subscriptionSchema.index({
  companyId: 1,
  status: 1,
  endDate: 1,
});

const Subscription = mongoose.model(
  "Subscription",
  subscriptionSchema
);

export default Subscription;
