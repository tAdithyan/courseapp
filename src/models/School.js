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



const classStudentSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
  },
  { timestamps: true },
);

const classSchema = new mongoose.Schema(
  {
    className: {
      type: String,
      required: true,
      trim: true,
    },

    section: {
      type: String,
      trim: true,
      default: "",
    },
    students: {
    type: [classStudentSchema],
      default: [],

    },
    
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
     installments: {
      type: [installmentSchema],
      default: [],
    },

    instructorId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    startDate: {
      type: String,
      default: "",
    },

    endDate: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["ACTIVE", "COMPLETED", "INACTIVE"],
      default: "ACTIVE",
    },

    remarks: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true },
);





const feeCollectionSchema = new mongoose.Schema(
  {
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },

    collectedDate: {
      type: Date,
      required: true,
      default: Date.now,
    },

    classId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    paymentMethod: {
      type: String,
      enum: ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "OTHER"],
      default: "CASH",
    },

    transactionReference: {
      type: String,
      trim: true,
      default: "",
    },

    receiptNumber: {
      type: String,
      trim: true,
      default: "",
    },

    remarks: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true },
);

const schoolSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    schoolName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    schoolCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },

    place: {
      type: String,
      required: true,
      trim: true,
    },

    address: {
      type: String,
      trim: true,
      default: "",
    },

    contactPerson: {
      type: String,
      trim: true,
      default: "",
    },

    phone: {
      type: String,
      trim: true,
      default: "",
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },

    classes: {
      type: [classSchema],
      default: [],
    },

    feeCollections: {
      type: [feeCollectionSchema],
      default: [],
    },

    status: {
      type: String,
      enum: ["ACTIVE", "INACTIVE"],
      default: "ACTIVE",
    },

    remarks: {
      type: String,
      trim: true,
      default: "",
    },

    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

schoolSchema.index({ companyId: 1, schoolCode: 1 }, { unique: true });

schoolSchema.index({
  companyId: 1,
  schoolName: 1,
});

const School = mongoose.models.School || mongoose.model("School", schoolSchema);

export default School;
