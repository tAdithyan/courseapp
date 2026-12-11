import mongoose from "mongoose";
import Subscription from "../models/Subscription.js";
import Company from "../models/Company.js";

// Allowed values
const ALLOWED_PLANS = ["FREE", "BASIC", "PREMIUM"];

const ALLOWED_BILLING_CYCLES = [
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
];

const ALLOWED_STATUSES = [
  "TRIAL",
  "ACTIVE",
  "EXPIRED",
  "CANCELLED",
  "PENDING",
];

const ALLOWED_PAYMENT_STATUSES = [
  "PENDING",
  "PAID",
  "FAILED",
  "REFUNDED",
];

const ALLOWED_PAYMENT_METHODS = [
  "UPI",
  "CARD",
  "NET_BANKING",
  "CASH",
  "BANK_TRANSFER",
  "FREE",
];

const isValidObjectId = (id) =>
  mongoose.Types.ObjectId.isValid(id);

// ==========================================
// CREATE SUBSCRIPTION
// POST /api/subscriptions
// ==========================================

export const createSubscription = async (req, res) => {
  try {
    const {
      companyId,
      plan,
      billingCycle,
      amount,
      currency,
      startDate,
      endDate,
      status,
      paymentStatus,
      paymentMethod,
      transactionId,
      autoRenew,
      createdBy,
      notes,
    } = req.body;

    // Required field validation
    if (
      !companyId ||
      !plan ||
      amount === undefined ||
      !startDate ||
      !endDate
    ) {
      return res.status(400).json({
        success: false,
        message:
          "companyId, plan, amount, startDate and endDate are required",
      });
    }

    // Validate company ID
    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid company ID",
      });
    }

    // Check company
    const company = await Company.findById(companyId);

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    // Validate plan
    if (!ALLOWED_PLANS.includes(plan)) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription plan",
      });
    }

    // Validate amount
    if (
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Amount must be a valid non-negative number",
      });
    }

    const parsedStartDate = new Date(startDate);
    const parsedEndDate = new Date(endDate);

    if (
      Number.isNaN(parsedStartDate.getTime()) ||
      Number.isNaN(parsedEndDate.getTime()) ||
      parsedEndDate <= parsedStartDate
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription dates",
      });
    }

    if (createdBy && !isValidObjectId(createdBy)) {
      return res.status(400).json({
        success: false,
        message: "Invalid createdBy ID",
      });
    }

    // Create subscription
    const subscription = await Subscription.create({
      companyId,
      plan,
      billingCycle,
      amount,
      currency,
      startDate: parsedStartDate,
      endDate: parsedEndDate,
      status,
      paymentStatus,
      paymentMethod,
      transactionId,
      autoRenew,
      createdBy: createdBy || null,
      notes,
    });

    // Store subscription reference in Company
    company.subscriptionPlan = subscription._id;
    await company.save();

    const populatedSubscription = await Subscription.findById(
      subscription._id
    ).populate("companyId", "name email slug");

    return res.status(201).json({
      success: true,
      message: "Subscription created successfully",
      subscription: populatedSubscription,
    });
  } catch (error) {
    console.error("Create subscription error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create subscription",
    });
  }
};

// ==========================================
// GET ALL SUBSCRIPTIONS
// GET /api/subscriptions
// ==========================================

export const getAllSubscriptions = async (req, res) => {
  try {
    const subscriptions = await Subscription.find()
      .populate("companyId", "name email slug")
      .populate("createdBy", "name email")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: subscriptions.length,
      subscriptions,
    });
  } catch (error) {
    console.error("Get subscriptions error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch subscriptions",
    });
  }
};

// ==========================================
// GET SINGLE SUBSCRIPTION
// GET /api/subscriptions/:subscriptionId
// ==========================================

export const getSubscriptionById = async (req, res) => {
  try {
    const { subscriptionId } = req.params;

    if (!isValidObjectId(subscriptionId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription ID",
      });
    }

    const subscription = await Subscription.findById(subscriptionId)
      .populate("companyId", "name email slug")
      .populate("createdBy", "name email");

    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: "Subscription not found",
      });
    }

    return res.status(200).json({
      success: true,
      subscription,
    });
  } catch (error) {
    console.error("Get subscription error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch subscription",
    });
  }
};

// ==========================================
// GET SUBSCRIPTIONS BY COMPANY
// GET /api/subscriptions/company/:companyId
// ==========================================

export const getSubscriptionsByCompany = async (req, res) => {
  try {
    const { companyId } = req.params;

    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid company ID",
      });
    }

    const company = await Company.findById(companyId).select(
      "name email slug subscriptionPlan"
    );

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const subscriptions = await Subscription.find({ companyId })
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      company,
      count: subscriptions.length,
      subscriptions,
    });
  } catch (error) {
    console.error("Get company subscriptions error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch company subscriptions",
    });
  }
};

// ==========================================
// UPDATE SUBSCRIPTION
// PUT /api/subscriptions/:subscriptionId
// ==========================================

export const updateSubscription = async (req, res) => {
  try {
    const { subscriptionId } = req.params;

    if (!isValidObjectId(subscriptionId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription ID",
      });
    }

    const subscription = await Subscription.findById(subscriptionId);

    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: "Subscription not found",
      });
    }

    const allowedFields = [
      "plan",
      "billingCycle",
      "amount",
      "currency",
      "startDate",
      "endDate",
      "status",
      "paymentStatus",
      "paymentMethod",
      "transactionId",
      "autoRenew",
      "cancelledAt",
      "notes",
    ];

    // Validate plan
    if (
      req.body.plan !== undefined &&
      !ALLOWED_PLANS.includes(req.body.plan)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription plan",
      });
    }

    if (
      req.body.billingCycle !== undefined &&
      !ALLOWED_BILLING_CYCLES.includes(req.body.billingCycle)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid billing cycle",
      });
    }

    if (
      req.body.status !== undefined &&
      !ALLOWED_STATUSES.includes(req.body.status)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription status",
      });
    }

    if (
      req.body.paymentStatus !== undefined &&
      !ALLOWED_PAYMENT_STATUSES.includes(req.body.paymentStatus)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment status",
      });
    }

    if (
      req.body.paymentMethod !== undefined &&
      !ALLOWED_PAYMENT_METHODS.includes(req.body.paymentMethod)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment method",
      });
    }

    if (req.body.amount !== undefined) {
      if (
        typeof req.body.amount !== "number" ||
        !Number.isFinite(req.body.amount) ||
        req.body.amount < 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid subscription amount",
        });
      }
    }

    // Update only allowed fields
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        subscription[field] = req.body[field];
      }
    }

    const finalStartDate = new Date(subscription.startDate);
    const finalEndDate = new Date(subscription.endDate);

    if (
      Number.isNaN(finalStartDate.getTime()) ||
      Number.isNaN(finalEndDate.getTime()) ||
      finalEndDate <= finalStartDate
    ) {
      return res.status(400).json({
        success: false,
        message: "End date must be later than start date",
      });
    }

    await subscription.save();

    const company = await Company.findById(subscription.companyId);

    // Keep the company reference in sync if this is its current subscription
    if (
      company &&
      (
        company.subscriptionPlan?.toString() === subscription._id.toString() ||
        ["ACTIVE", "TRIAL"].includes(subscription.status)
      )
    ) {
      company.subscriptionPlan = subscription._id;
      await company.save();
    }

    const updatedSubscription = await Subscription.findById(
      subscription._id
    )
      .populate("companyId", "name email slug")
      .populate("createdBy", "name email");

    return res.status(200).json({
      success: true,
      message: "Subscription updated successfully",
      subscription: updatedSubscription,
    });
  } catch (error) {
    console.error("Update subscription error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update subscription",
    });
  }
};

// ==========================================
// DELETE SUBSCRIPTION
// DELETE /api/subscriptions/:subscriptionId
// ==========================================

export const deleteSubscription = async (req, res) => {
  try {
    const { subscriptionId } = req.params;

    if (!isValidObjectId(subscriptionId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription ID",
      });
    }

    const subscription = await Subscription.findById(subscriptionId);

    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: "Subscription not found",
      });
    }

    // Remove the company reference if it points to this subscription
    const company = await Company.findOne({
      _id: subscription.companyId,
      subscriptionPlan: subscription._id,
    });

    if (company) {
      company.subscriptionPlan = null;
      await company.save();
    }

    await Subscription.findByIdAndDelete(subscriptionId);

    return res.status(200).json({
      success: true,
      message: "Subscription deleted successfully",
    });
  } catch (error) {
    console.error("Delete subscription error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete subscription",
    });
  }
};