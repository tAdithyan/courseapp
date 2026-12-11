
import mongoose from "mongoose";

const leaveBalanceSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },

    year: {
      type: Number,
      required: true,
    },

    leaveType: {
      type: String,
      enum: [
        "CASUAL",
        "SICK",
        "EARNED",
        "ANNUAL",
        "MATERNITY",
        "PATERNITY",
        "UNPAID",
        "COMPENSATORY",
        "OTHER",
      ],
      required: true,
    },

    allocatedDays: {
      type: Number,
      default: 0,
      min: 0,
    },

    usedDays: {
      type: Number,
      default: 0,
      min: 0,
    },

    pendingDays: {
      type: Number,
      default: 0,
      min: 0,
    },

    carriedForwardDays: {
      type: Number,
      default: 0,
      min: 0,
    },

    remainingDays: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

leaveBalanceSchema.index(
  {
    companyId: 1,
    employeeId: 1,
    year: 1,
    leaveType: 1,
  },
  { unique: true }
);

const LeaveBalance = mongoose.model(
  "LeaveBalance",
  leaveBalanceSchema
);

export default LeaveBalance;
