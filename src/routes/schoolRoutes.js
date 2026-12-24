
import express from "express";

import { protect } from "../middleware/authMiddleware.js";

import {
  createSchool,
  getAllSchools,
  getSchoolById,
  updateSchool,
  deleteSchool,

  addSchoolClass,
  getSchoolClasses,
  updateSchoolClass,
  deleteSchoolClass,

  getClassStudents,
  addOrCreateClassStudent,
  updateClassStudent,
  removeOrDeleteClassStudent,

  addSchoolFee,
  getSchoolFees,
  updateSchoolFee,
  deleteSchoolFee,

  createDailyTopic,
  getDailyTopics,
  updateDailyTopic,
  deleteDailyTopic,
createClassFee,

  getClassFees
} from "../controllers/schoolController.js";

const router = express.Router();

router.use(protect);

// ========================================
// DAILY TOPIC ROUTES
// Keep these BEFORE /:id routes
// ========================================

router.post("/daily-topics", createDailyTopic);
router.get("/daily-topics", getDailyTopics);
router.put("/daily-topics/:id", updateDailyTopic);
router.delete("/daily-topics/:id", deleteDailyTopic);

// ========================================
// SCHOOL ROUTES
// ========================================

router.post("/", createSchool);
router.get("/", getAllSchools);
router.get("/:id", getSchoolById);
router.put("/:id", updateSchool);
router.delete("/:id", deleteSchool);

// ========================================
// CLASS ROUTES
// ========================================

router.post("/:schoolId/classes", addSchoolClass);
router.get("/:schoolId/classes", getSchoolClasses);

router.put("/:schoolId/classes/:classId", updateSchoolClass);
router.delete("/:schoolId/classes/:classId", deleteSchoolClass);

// ========================================
// CLASS STUDENT ROUTES
// ========================================

router.get("/:schoolId/classes/:classId/students", getClassStudents);
router.post("/:schoolId/classes/:classId/students", addOrCreateClassStudent);
router.put("/:schoolId/classes/:classId/students/:studentId", updateClassStudent);
router.delete("/:schoolId/classes/:classId/students/:studentId", removeOrDeleteClassStudent);

// ========================================
// FEE COLLECTION ROUTES
// ========================================


router.get("/:schoolId/fees/class/:classId", getClassFees);

router.post("/:schoolId/fees", addSchoolFee);
// router.get("/:schoolId/fees", getSchoolFees);


router.get("/:schoolId/:classId/fees", getClassFees);

// router.post("/:schoolId/:classId/fees/installments", createClassFee);
router.post("/:schoolId/classes/:classId/fees/installments", createClassFee);

router.get("/:schoolId/:classId/fees/installments", getClassFees);



router.put("/:schoolId/fees/:feeId", updateSchoolFee);
router.delete("/:schoolId/fees/:feeId", deleteSchoolFee);


router.get( "/:schoolId/classes/:classId/fees", getClassFees );
export default router;
