
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import Company from "../models/Company.js";
import Employee from "../models/Employee.js";

// ========================================
// AUTHENTICATION MIDDLEWARE
// Supports Company Login + Employee Login
// ========================================

export const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication token missing",
      });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    // Verify JWT
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded.sub || !decoded.companyId) {
      return res.status(401).json({
        success: false,
        message: "Invalid token payload",
      });
    }

    if (
      !mongoose.isValidObjectId(decoded.sub) ||
      !mongoose.isValidObjectId(decoded.companyId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid token data",
      });
    }

    // ========================================
    // CHECK COMPANY
    // ========================================

    const company = await Company.findOne({
      _id: decoded.companyId,
      status: "ACTIVE",
    });

    if (!company) {
      return res.status(403).json({
        success: false,
        message: "Company access is not available",
      });
    }

    // ========================================
    // COMPANY LOGIN
    // Company token has sub === companyId
    // ========================================

    if (decoded.sub === decoded.companyId) {
      req.user = {
        _id: company._id,
        companyId: company._id,
        name: company.name,
        email: company.email,
        role: "COMPANY_ADMIN",
        accountType: "COMPANY",
      };

      req.company = company;
      req.companyId = company._id;

      return next();
    }

    // ========================================
    // EMPLOYEE LOGIN
    // Employee token carries accountType EMPLOYEE
    // ========================================

    if (decoded.accountType === "EMPLOYEE") {
      const employee = await Employee.findOne({
        _id: decoded.sub,
        companyId: decoded.companyId,
        isDeleted: false,
      }).lean();

      if (!employee || employee.status !== "Active") {
        return res.status(401).json({
          success: false,
          message: "Employee account is not available",
        });
      }

      req.user = {
        _id: employee._id,
        companyId: employee.companyId,
        name: employee.name,
        email: employee.email,
        role: "EMPLOYEE",
        accountType: "EMPLOYEE",
      };

      req.employee = employee;
      req.company = company;
      req.companyId = company._id;

      return next();
    }

    // ========================================
    // COMPANY USER LOGIN
    // ========================================

    const user = await User.findById(decoded.sub);

    if (!user || user.status !== "ACTIVE") {
      return res.status(401).json({
        success: false,
        message: "User account is not available",
      });
    }

    // Verify user's company relationship
    if (
      !user.companyId ||
      user.companyId.toString() !== decoded.companyId
    ) {
      return res.status(403).json({
        success: false,
        message: "Invalid company access",
      });
    }

    req.user = user;
    req.company = company;
    req.companyId = company._id;

    next();

  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError" ||
      error.name === "NotBeforeError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired token",
      });
    }

    console.error("Authentication error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// ========================================
// ROLE AUTHORIZATION
// ========================================

export const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action",
      });
    }

    next();
  };
};
