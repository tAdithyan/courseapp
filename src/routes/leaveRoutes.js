import express from "express";

import { protect } from "../middleware/authMiddleware.js";

import {
  applyLeave,
  getLeaves,
  getLeaveById,
  updateLeave,
  approveLeave,
  rejectLeave,
  cancelLeave,
  getEmployeeLeaves,
  getLeaveBalance,
  createLeavePolicy,
  getLeavePolicies,
  updateLeavePolicy,
} from "../controllers/leaveController.js";

const router = express.Router();

router.use(protect);

// ========================================
// LEAVE POLICY ROUTES
// Keep before /:id routes
// ========================================

router.post("/policies", createLeavePolicy);
router.get("/policies", getLeavePolicies);
router.put("/policies/:id", updateLeavePolicy);

// ========================================
// EMPLOYEE LEAVE ROUTES
// ========================================

router.get("/employee/:employeeId", getEmployeeLeaves);
router.get("/balance/:employeeId", getLeaveBalance);

// ========================================
// LEAVE ROUTES
// ========================================

router.post("/", applyLeave);
router.get("/", getLeaves);

router.patch("/:id/approve", approveLeave);
router.patch("/:id/reject", rejectLeave);
router.patch("/:id/cancel", cancelLeave);

router.get("/:id", getLeaveById);
router.put("/:id", updateLeave);

export default router;
