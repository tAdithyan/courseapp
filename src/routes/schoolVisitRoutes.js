import express from "express";

import { protect } from "../middleware/authMiddleware.js";

import {
  createSchoolVisit,
  getSchoolVisits,
  getSchoolVisitSummary,
  updateSchoolVisit,
  deleteSchoolVisit,
} from "../controllers/schoolVisitController.js";

const router = express.Router();

router.use(protect);

// Summary must stay before /:id routes
router.get("/summary", getSchoolVisitSummary);

router.post("/", createSchoolVisit);
router.get("/", getSchoolVisits);
router.put("/:id", updateSchoolVisit);
router.delete("/:id", deleteSchoolVisit);

export default router;
