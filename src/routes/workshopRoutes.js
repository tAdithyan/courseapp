import express from "express";

import { protect } from "../middleware/authMiddleware.js";

import {
  createWorkshop,
  deleteWorkshop,
  getWorkshopById,
  getWorkshopSummary,
  getWorkshops,
  updateWorkshop,
} from "../controllers/workshopController.js";

const router = express.Router();

router.use(protect);

router.post("/", createWorkshop);
router.get("/", getWorkshops);
router.get("/summary", getWorkshopSummary);
router.get("/:id", getWorkshopById);
router.put("/:id", updateWorkshop);
router.delete("/:id", deleteWorkshop);

export default router;
