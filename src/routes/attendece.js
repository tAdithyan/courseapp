import express from "express";

import {
  createAttendence,
  getAttendenceByStudentandCourse,
  getAttendenceByCourse,
  getAttendenceByStudent,
  updateAttendence,
  getAttendenceByStudentandCourseBasedonDate,
  getAttendanceByCourseAndDateRange,
  markCourseAttendance
} from "../controllers/attendenceController.js";

const router = express.Router();

// Create attendance
router.post("/", createAttendence);

// Get attendance for an entire course within a date range
router.get(
  "/courses/:courseId",
  getAttendanceByCourseAndDateRange
);

// Get attendance for a student and course
router.get(
  "/student/:studentId/course/:courseId",
  getAttendenceByStudentandCourse
);

// Get attendance for a student and course by date
router.get(
  "/student/:studentId/course/:courseId/date-range",
  getAttendenceByStudentandCourseBasedonDate
);

// Get attendance by course
router.get(
  "/course/:courseId",
  getAttendenceByCourse
);

// Get attendance by student
router.get(
  "/student/:studentId",
  getAttendenceByStudent
);


router.post(
  "/courses/:courseId",
  markCourseAttendance
);



// Update attendance
router.put("/:id", updateAttendence);

export default router;