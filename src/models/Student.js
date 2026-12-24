import mongoose from "mongoose";

const installmentSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },

    installmentNumber: {
      type: Number,
      required: true,
      min: 1,
    },

    amount: {
      type: Number,
      required: true,
      min: 0,
    },

    dueDate: {
      type: Date,
      required: true,
    },

    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    status: {
      type: String,
      enum: ["PENDING", "PARTIAL", "PAID", "OVERDUE"],
      default: "PENDING",
    },

    paidDate: {
      type: Date,
      default: null,
    },

    paymentMethod: {
      type: String,
      enum: [
        "CASH",
        "UPI",
        "BANK_TRANSFER",
        "CARD",
        "RAZORPAY",
        "OTHER",
        null,
      ],
      default: null,
    },

    transactionId: {
      type: String,
      trim: true,
      default: "",
    },

    notes: {
      type: String,
      trim: true,
      default: "",
    },
  },
  {
    _id: true,
  }
);

const studentSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    studentCode: {
      type: String,
      required: true,
      trim: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },

    phone: {
      type: String,
      trim: true,
      default: "",
    },

    guardianName: {
      type: String,
      trim: true,
      default: "",
    },

    guardianPhone: {
      type: String,
      trim: true,
      default: "",
    },

    schoolName: {
      type: String,
      trim: true,
      default: "",
    },

    studentType: {
      type: String,
      enum: ["COMPANY", "SCHOOL"],
      default: "COMPANY",
      index: true,
    },

    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      default: null,
      index: true,
    },

    classId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    courseName: {
      type: String,
      trim: true,
      default: "",
    },

    courseFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    admissionDate: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["Active", "Completed", "Inactive"],
      default: "Active",
    },

    address: {
      type: String,
      default: "",
    },

    // -----------------------------
    // COURSE INSTALLMENTS
    // -----------------------------
    installments: {
      type: [installmentSchema],
      default: [],
    },

    // -----------------------------
    // PER-COURSE COMPLETION DATES
    // -----------------------------
    courseProgress: {
      type: [
        {
          courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: true,
          },
          expectedCompletionDate: {
            type: String,
            default: null,
          },
          completedDate: {
            type: String,
            default: null,
          },
        },
      ],
      default: [],
    },

    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  {
    timestamps: true,
  }
);

studentSchema.index(
  { companyId: 1, studentCode: 1 },
  { unique: true }
);

studentSchema.index({
  companyId: 1,
  name: 1,
});

studentSchema.index({
  companyId: 1,
  "installments.courseId": 1,
});

export default mongoose.model("Student", studentSchema);