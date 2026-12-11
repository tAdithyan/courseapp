import express from "express";

import { protect } from "../middleware/authMiddleware.js";

import {
  createPurchase,
  deletePurchase,
  getPurchaseById,
  getPurchases,
  updatePurchase,
} from "../controllers/purchaseController.js";

const router = express.Router();

router.use(protect);

router.post("/", createPurchase);
router.get("/", getPurchases);
router.get("/:id", getPurchaseById);
router.put("/:id", updatePurchase);
router.delete("/:id", deletePurchase);

export default router;
