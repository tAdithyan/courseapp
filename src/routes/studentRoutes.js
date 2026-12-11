import {
    getStudents, CreateStudent, updateStudent, deleteStudent, getStudentById,getCoursesByStudentId,removeStudentFromCourse
} from "../controllers/studentController.js";

import express from "express";


import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);


router.route("/").get(getStudents).post(CreateStudent);
router.route("/:id").get(getStudentById).put(updateStudent).delete(deleteStudent);
router.route("/:id/courses").get(getCoursesByStudentId);
router.delete( "/:courseId/:studentId", removeStudentFromCourse );
export default router;
