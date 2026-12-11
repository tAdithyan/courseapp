import express from "express";

import { protect } from "../middleware/authMiddleware.js";

import {
  createAdjustment,
  getProductStock,
  getStock,
  getStockHistory,
} from "../controllers/stockController.js";

const router = express.Router();

router.use(protect);

// Keep the fixed paths before /:productId
router.get("/history", getStockHistory);
router.post("/adjustment", createAdjustment);

router.get("/", getStock);
router.get("/:productId", getProductStock);

export default router;
