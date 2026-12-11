// models/Course.js

import mongoose from "mongoose";

const syllabusSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
    },

    topics: [
      {
        type: String,
        trim: true,
      },
    ],

    order: {
      type: Number,
      default: 0,
    },

    duration: {
      type: Number,
      default: 0,
    },
  },
  { _id: true }
);

const courseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
    },

    shortDescription: {
      type: String,
      default: "",
    },

    level: {
      type: String,
      enum: ["BEGINNER", "INTERMEDIATE", "ADVANCED"],
      default: "BEGINNER",
    },

    courseType: {
      type: String,
      enum: ["ONLINE", "OFFLINE", "LIVE", "HYBRID"],
      default: "ONLINE",
    },

    duration: {
      value: {
        type: Number,
        default: 0,
      },
      unit: {
        type: String,
        enum: ["HOURS", "DAYS", "WEEKS", "MONTHS"],
        default: "HOURS",
      },
    },

    price: {
      type: Number,
      default: 0,
      min: 0,
    },

    isFree: {
      type: Boolean,
      default: false,
    },

    status: {
      type: String,
      enum: ["DRAFT", "PUBLISHED", "ARCHIVED"],
      default: "DRAFT",
    },

    certificateEnabled: {
      type: Boolean,
      default: true,
    },

    enrollmentLimit: {
      type: Number,
      default: null,
    },

    publishedAt: {
      type: Date,
      default: null,
    },

    syllabus: {
      type: [syllabusSchema],
      default: [],
    },

    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },

    classDays: [
      {
        type: String,
        enum: ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"],
      },
    ],

    students: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Student",
      },
    ],
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("Course", courseSchema);