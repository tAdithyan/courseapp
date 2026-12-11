import mongoose from "mongoose";

const leavePolicySchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    leaveType: {
      type: String,
      required: true,
      trim: true,
    },

    daysPerYear: {
      type: Number,
      default: 0,
      min: 0,
    },

    maxDaysPerApplication: {
      type: Number,
      default: 0,
      min: 0,
    },

    carryForward: {
      type: Boolean,
      default: false,
    },

    paidLeave: {
      type: Boolean,
      default: true,
    },

    requiresApproval: {
      type: Boolean,
      default: true,
    },

    description: {
      type: String,
      trim: true,
      default: "",
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// One policy per leave type in a company
leavePolicySchema.index(
  { companyId: 1, leaveType: 1 },
  { unique: true }
);

const LeavePolicy =
  mongoose.models.LeavePolicy ||
  mongoose.model("LeavePolicy", leavePolicySchema);

export default LeavePolicy;
