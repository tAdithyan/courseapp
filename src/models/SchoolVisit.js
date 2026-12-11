import mongoose from "mongoose";

const schoolVisitSchema = new mongoose.Schema(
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
      index: true,
    },

    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },

    classId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    date: {
      type: String,
      required: true,
    },

    checkIn: {
      type: String,
      default: "",
    },

    checkOut: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["PLANNED", "VISITED", "NOT_VISITED"],
      default: "VISITED",
    },

    remarks: {
      type: String,
      trim: true,
      default: "",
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

// One visit record per employee, school and day.
// An employee can visit more than one school in a day.
schoolVisitSchema.index(
  {
    companyId: 1,
    employeeId: 1,
    schoolId: 1,
    date: 1,
  },
  {
    unique: true,
  }
);

schoolVisitSchema.index({ companyId: 1, date: 1 });

const SchoolVisit =
  mongoose.models.SchoolVisit ||
  mongoose.model("SchoolVisit", schoolVisitSchema);

export default SchoolVisit;
