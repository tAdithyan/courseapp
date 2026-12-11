import mongoose from "mongoose";
const attendenceSchema = new mongoose.Schema(
  {
    studentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Student",
        required: true,
      },
    courseId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Course",
        required: true,
      },
    date: {
        type: Date,
        required: true,
      },
    status: {
        type: String,
        enum: ["PRESENT", "ABSENT", "LATE", "EXCUSED"],
        default: "ABSENT",
      },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("Attendence", attendenceSchema);