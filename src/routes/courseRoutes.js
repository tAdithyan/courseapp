import {
  getAllCourses,
  getCourseById,
  createCourse,
  updateCourse,
  deleteCourse,
  addStudentToCourse,
  getCourseStudents,
  addOrCreateStudentInCourse,
  updateStudentInCourse,
  removeOrDeleteStudentInCourse,
  addSyllabus,
  getSyllabus,
  updateSyllabus,
  deleteSyllabus,
  getSyllabusByCourse
} from "../controllers/courseController.js";
import express from "express";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();
router.use(protect);
router.get("/", getAllCourses);
router.post("/add-student", addStudentToCourse);
router.get("/:courseId/students", getCourseStudents);
router.post("/:courseId/students", addOrCreateStudentInCourse);
router.put("/:courseId/students/:studentId", updateStudentInCourse);
router.delete("/:courseId/students/:studentId", removeOrDeleteStudentInCourse);
router.get("/course/:courseId", /* authMiddleware, */ getSyllabusByCourse);
router.get("/:id", getCourseById);
router.post("/", createCourse);
router.put("/:id", updateCourse);
router.delete("/:id", deleteCourse);
router.get("/:id/syllabus", getSyllabus);

// Add syllabus module
router.post("/:id/syllabus", addSyllabus);

// Update syllabus module
router.put("/:id/syllabus/:syllabusId", updateSyllabus);
// Delete syllabus module
router.delete("/:id/syllabus/:syllabusId", deleteSyllabus);
export default router;

