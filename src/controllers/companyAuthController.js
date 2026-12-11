import Company from "../models/Company.js";
import jwt from "jsonwebtoken";

export const RegisterCompany = async (req, res) => {
  try {
    const { name, slug, email, password, phone, logo, primarycolor, address } = req.body;

    const company = new Company({
      name,
      slug,
      email,
      password,
      phone,
      logo,
      primarycolor,
      address,
    });

    await company.save();

    return res.status(201).json({
      success: true,
      message: "Company registered successfully",
      company: {
        id: company._id,
        name: company.name,
        slug: company.slug,
        email: company.email,
        primarycolor: company.primarycolor,
      },
    });
  } catch (error) {
    console.error("Error registering company:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Company slug already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};


export const loginCompany = async (req, res) => {
  try {
    const { email, password, slug } = req.body;

    if (!email || !password || !slug) {
      return res.status(400).json({
        success: false,
        message: "Company slug, email and password are required",
      });
    }

    // Find company and populate subscription details
    const company = await Company.findOne({
      slug: slug.trim().toLowerCase(),
      email: email.trim().toLowerCase(),
    })
      .select("+password")
      .populate({
        path: "subscriptionPlan",
        select:
          "plan billingCycle amount currency startDate endDate status paymentStatus paymentMethod transactionId autoRenew",
      });

    if (!company) {
      return res.status(401).json({
        success: false,
        message: "Invalid company credentials",
      });
    }

    if (company.status !== "ACTIVE") {
      return res.status(403).json({
        success: false,
        message: `Company account is ${company.status.toLowerCase()}`,
      });
    }

    const isMatch = await company.comparePassword(password);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid company credentials",
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      {
        sub: company._id.toString(),
        companyId: company._id.toString(),
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "1d",
      }
    );

    return res.status(200).json({
      success: true,
      message: "Company login successful",
      token,

      company: {
        id: company._id,
        name: company.name,
        slug: company.slug,
        email: company.email,
        phone: company.phone,
        logo: company.logo,
        primarycolor: company.primarycolor,
        address: company.address,
        status: company.status,

        // Complete populated subscription details
        subscriptionPlan: company.subscriptionPlan,
      },
    });
  } catch (error) {
    console.error("Company login error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};



export const getAllCompany = async (req, res) => {
  try {
    const companies = await Company.find({})
      .select("-password")
      .populate("subscriptionPlan", "plan status startDate endDate amount")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: companies.length,
      companies,
    });
  } catch (error) {
    console.error("Get all companies error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch companies",
      error: error.message,
    });
  }
};

export const updateCompanyStatus = async (req, res) => {
  try {
    const { companyId } = req.params;
    const { status } = req.body;

    const allowedStatuses = [
      "ACTIVE",
      "SUSPENDED",
      "INACTIVE",
      "PENDING",
    ];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid company status",
        allowedStatuses,
      });
    }

    const company = await Company.findById(companyId);

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    company.status = status;
    await company.save();

    return res.status(200).json({
      success: true,
      message: "Company status updated successfully",
      company: {
        id: company._id,
        name: company.name,
        email: company.email,
        slug: company.slug,
        status: company.status,
      },
    });
  } catch (error) {
    console.error("Update company status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update company status",
    });
  }
};

export const editCompany = async (req, res) => {
  try {
    const { companyId } = req.params;

    const {
      name,
      slug,
      email,
      password,
      phone,
      logo,
      primarycolor,
      subscriptionPlan,
      address,
    } = req.body;

    const company = await Company.findById(companyId);

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    // Update basic details
    if (name !== undefined) company.name = name.trim();

    if (slug !== undefined) {
      company.slug = slug.trim().toLowerCase();
    }

    if (email !== undefined) {
      company.email = email.trim().toLowerCase();
    }

    if (phone !== undefined) company.phone = phone;
    if (logo !== undefined) company.logo = logo;
    if (primarycolor !== undefined) company.primarycolor = primarycolor;

    if (subscriptionPlan !== undefined) {
      company.subscriptionPlan = subscriptionPlan;
    }

    // Update password only when provided
    if (password && password.trim()) {
      company.password = password;
    }

    // Update address
    if (address !== undefined) {
      company.address = {
        ...company.address.toObject(),
        ...address,
      };
    }

    // Save triggers schema validation and password hashing
    await company.save();

    return res.status(200).json({
      success: true,
      message: "Company updated successfully",
      company: {
        id: company._id,
        name: company.name,
        slug: company.slug,
        email: company.email,
        phone: company.phone,
        logo: company.logo,
        primarycolor: company.primarycolor,
        subscriptionPlan: company.subscriptionPlan,
        status: company.status,
        address: company.address,
      },
    });
  } catch (error) {
    console.error("Edit company error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Company slug or email already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update company",
      error: error.message,
    });
  }
};

