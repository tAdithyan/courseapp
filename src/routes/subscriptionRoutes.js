
import express from "express";

import {
  createSubscription,
  getAllSubscriptions,
  getSubscriptionById,
  getSubscriptionsByCompany,
  updateSubscription,
  deleteSubscription,
//   getCompanySubscriptionList,
} from "../controllers/subscriptionController.js";

const router = express.Router();

// Create subscription
router.post("/", createSubscription);

// Get all subscriptions
router.get("/", getAllSubscriptions);

// // Get latest subscription for each company
// router.get("/company-list", getCompanySubscriptionList);

// Get subscriptions belonging to a company
router.get("/company/:companyId", getSubscriptionsByCompany);

// Get one subscription
router.get("/:subscriptionId", getSubscriptionById);

// Update subscription
router.put("/:subscriptionId", updateSubscription);

// Delete subscription
router.delete("/:subscriptionId", deleteSubscription);

export default router;
