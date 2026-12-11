import express from "express";

import { protect } from "../middleware/authMiddleware.js";

import {
  getInventoryDashboard,
  getInventoryReports,
} from "../controllers/inventoryController.js";

const router = express.Router();

router.use(protect);

router.get("/dashboard", getInventoryDashboard);
router.get("/reports", getInventoryReports);

export default router;
