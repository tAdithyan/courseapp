import { getAllCourses,
  getCourseById,
  createCourse,
  updateCourse,
  deleteCourse,
  addStudentToCourse,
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
router.get("/:id", getCourseById);
router.post("/", createCourse);
router.put("/:id", updateCourse);
router.delete("/:id", deleteCourse);
router.post("/add-student", addStudentToCourse);
router.get("/:id/syllabus", getSyllabus);

// Add syllabus module
router.post("/:id/syllabus", addSyllabus);

// Update syllabus module
router.put("/:id/syllabus/:syllabusId", updateSyllabus);
router.get("/course/:courseId", /* authMiddleware, */ getSyllabusByCourse);
// Delete syllabus module
router.delete("/:id/syllabus/:syllabusId", deleteSyllabus);
export default router;

