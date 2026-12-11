
import express from "express";
import { protect } from "../middleware/authMiddleware.js";

import {
  employeeLogin,
  createEmployee,
  getEmployees,
  getEmployeeById,
  updateEmployee,
  deleteEmployee,
  getEmployeeAttendance,
  markEmployeeAttendance,
} from "../controllers/employeeController.js";

const router = express.Router();

// Public employee login (company slug + employee code or email + password)
router.post("/login", employeeLogin);

// All other employee routes require authentication
router.use(protect);

// Employee CRUD
router.post("/", createEmployee);
router.get("/", getEmployees);
router.get("/:id", getEmployeeById);
router.put("/:id", updateEmployee);
router.delete("/:id", deleteEmployee);

// Employee attendance
router.get("/:id/attendance", getEmployeeAttendance);
router.post("/:id/attendance", markEmployeeAttendance);

export default router;
