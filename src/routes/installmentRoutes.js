import express from "express";

import {
  addInstallment,
  getStudentInstallments,
  updateInstallment,
  deleteInstallment,
} from "../controllers/installmentController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();
router.use(protect);

/*
 * Add installment for a student's course
 */
router.post(
  "/:studentId/courses/:courseId/installments",
  addInstallment
);

/*
 * Get installments for a student's course
 */
router.get(
  "/:studentId/courses/:courseId/payments",
  getStudentInstallments
);

/*
 * Update installment
 */
router.patch(
  "/:studentId/installments/:installmentId",
  updateInstallment
);

/*
 * Delete installment
 */
router.delete(
  "/:studentId/installments/:installmentId",
  deleteInstallment
);

export default router;