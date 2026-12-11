import mongoose from "mongoose";

const workshopStudentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Student name is required"],
      trim: true,
    },

    contact: {
      type: String,
      trim: true,
      default: "",
    },

    attended: {
      type: Boolean,
      default: true,
    },

    repeatCustomer: {
      type: Boolean,
      default: false,
    },

    fees: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false }
);

const workshopSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    title: {
      type: String,
      required: [true, "Workshop name is required"],
      trim: true,
    },

    date: {
      type: String,
      required: [true, "Workshop date is required"],
      index: true,
    },

    location: {
      type: String,
      trim: true,
      default: "",
    },

    notes: {
      type: String,
      trim: true,
      default: "",
    },

    students: {
      type: [workshopStudentSchema],
      default: [],
    },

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

workshopSchema.index({ companyId: 1, date: -1 });
workshopSchema.index({ companyId: 1, title: 1 });

const Workshop =
  mongoose.models.Workshop || mongoose.model("Workshop", workshopSchema);

export default Workshop;
