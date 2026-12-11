
import bcrypt from "bcryptjs";
import Company from "../models/Company.js";
import User from "../models/User.js";
import generateToken from "../utils/generateToken.js";

const createSlug = (value) => {
  const base = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 45);

  return `${base}-${Date.now().toString(36)}`;
};

// ========================================
// COMPANY REGISTRATION
// ========================================

export const registerCompany = async (req, res, next) => {
  try {
    const { companyName, name, email, password } = req.body;

    if (!companyName || !name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "All fields are required"
      });
    }

    if (companyName.trim().length > 120) {
      return res.status(400).json({
        success: false,
        message: "Company name is too long"
      });
    }

    if (name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: "Name is too long"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address"
      });
    }

    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({
        success: false,
        message: "Password must contain between 8 and 72 characters"
      });
    }

    const existingUser = await User.findOne({
      email: normalizedEmail
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists"
      });
    }

    // Create company
    const company = await Company.create({
      name: companyName.trim(),
      slug: createSlug(companyName),
      email: normalizedEmail
    });

    try {
      const hashedPassword = await bcrypt.hash(password, 12);

      // First user becomes SUPER_ADMIN
      const user = await User.create({
        companyId: company._id,
        name: name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role: "SUPER_ADMIN"
      });

      const token = generateToken(user);

      return res.status(201).json({
        success: true,
        message: "Company registered successfully",
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          companyId: company._id
        },
        company: {
          id: company._id,
          name: company.name,
          slug: company.slug
        }
      });
    } catch (error) {
      // Avoid leaving an empty company if user creation fails
      await Company.findByIdAndDelete(company._id);
      throw error;
    }
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists"
      });
    }

    next(error);
  }
};

// ========================================
// LOGIN
// ========================================

export const loginUser = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({
      email: normalizedEmail
    }).select("+password");

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password"
      });
    }

    if (user.status !== "ACTIVE") {
      return res.status(403).json({
        success: false,
        message: "Your account is inactive or blocked"
      });
    }

    const company = await Company.findById(user.companyId);

    if (!company || company.status !== "ACTIVE") {
      return res.status(403).json({
        success: false,
        message: "Your company account is not active"
      });
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password"
      });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        companyId: company._id
      },
      company: {
        id: company._id,
        name: company.name,
        slug: company.slug
      }
    });
  } catch (error) {
    next(error);
  }
};

// ========================================
// GET LOGGED-IN USER
// ========================================

export const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      companyId: req.user.companyId
    },
    company: {
      id: req.company._id,
      name: req.company.name,
      slug: req.company.slug,
      subscriptionPlan: req.company.subscriptionPlan
    }
  });
};
