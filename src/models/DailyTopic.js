
import mongoose from "mongoose";

const dailyTopicSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },

    classId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },

    instructorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
      index: true,
    },
 
    date: {
      type: String,
      required: true,
    },

    topicsCovered: [
      {
        type: String,
        trim: true,
      },
    ],

    completionStatus: {
      type: String,
      enum: [
        "COMPLETED",
        "PARTIALLY_COMPLETED",
        "NOT_CONDUCTED",
      ],
      default: "COMPLETED",
    },

    remarks: {
      type: String,
      trim: true,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

dailyTopicSchema.index(
  {
    companyId: 1,
    classId: 1,
    date: 1,
  },
  {
    unique: true,
  }
);

const DailyTopic =
  mongoose.models.DailyTopic ||
  mongoose.model("DailyTopic", dailyTopicSchema);

export default DailyTopic;
