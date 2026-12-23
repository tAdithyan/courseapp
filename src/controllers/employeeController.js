
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import Employee from "../models/Employee.js";
import EmployeeAttendance from "../models/EmployeeAttendance.js";
import Company from "../models/Company.js";

const ALLOWED_STATUSES = ["Active", "On Leave", "Inactive"];

const ALLOWED_ATTENDANCE_STATUSES = [
  "Present",
  "Absent",
  "Late",
  "Leave",
];

// ==========================================
// COMMON VALIDATION
// ==========================================

const isValidDate = (date) => {
  if (typeof date !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;

  const [year, month, day] = date.split("-").map(Number);

  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

const validateEmployee = (data, requireName = false) => {
  if (requireName && (!data.name || !data.name.trim())) {
    return "Employee name is required";
  }

  if (
    data.name !== undefined &&
    (!String(data.name).trim() || String(data.name).length > 100)
  ) {
    return "Please provide a valid employee name";
  }

  if (
    data.email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)
  ) {
    return "Please provide a valid email address";
  }

  if (
    data.salary !== undefined &&
    (!Number.isFinite(Number(data.salary)) ||
      Number(data.salary) < 0)
  ) {
    return "Salary must be a valid non-negative number";
  }

  if (
    data.status !== undefined &&
    !ALLOWED_STATUSES.includes(data.status)
  ) {
    return "Invalid employee status";
  }

  if (
    data.joiningDate &&
    !isValidDate(data.joiningDate)
  ) {
    return "Invalid joining date. Use YYYY-MM-DD";
  }

  return null;
};

const getCompanyId = (req) =>
  req.companyId || req.user?.companyId;

const getEmployeeCode = () =>
  `EMP-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

// ==========================================
// EMPLOYEE LOGIN
// POST /api/v1/employees/login
// ==========================================

export const employeeLogin = async (req, res) => {
  try {
    const {
      companySlug,
      identifier,
      password,
    } = req.body;

    if (!companySlug || !identifier || !password) {
      return res.status(400).json({
        success: false,
        message: "Company slug, employee code/email and password are required",
      });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    // Find company
    const company = await Company.findOne({
      slug: String(companySlug).trim().toLowerCase(),
      status: "ACTIVE",
    });

    if (!company) {
      return res.status(401).json({
        success: false,
        message: "Invalid company or employee credentials",
      });
    }

    const loginIdentifier = String(identifier).trim();

    // Find employee inside this company only
    const employee = await Employee.findOne({
      companyId: company._id,
      isDeleted: false,
      $or: [
        {
          employeeCode: loginIdentifier.toUpperCase(),
        },
        {
          email: loginIdentifier.toLowerCase(),
        },
      ],
    }).select("+hashedPassword");

    if (!employee) {
      return res.status(401).json({
        success: false,
        message: "Invalid employee credentials",
      });
    }

    if (employee.status !== "Active") {
      return res.status(403).json({
        success: false,
        message: `Employee account is ${employee.status}`,
      });
    }

    if (!employee.hashedPassword) {
      return res.status(401).json({
        success: false,
        message:
          "This employee has no password yet. Ask your admin to set one.",
      });
    }

    // Compare password
    const isMatch = await bcrypt.compare(
      password,
      employee.hashedPassword
    );

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid employee credentials",
      });
    }

    // Generate employee JWT
    const token = jwt.sign(
      {
        sub: employee._id.toString(),
        companyId: company._id.toString(),
        accountType: "EMPLOYEE",
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "1d",
      }
    );

    const employeeData = employee.toObject();

    delete employeeData.hashedPassword;

    return res.status(200).json({
      success: true,
      message: "Employee login successful",
      token,
      employee: employeeData,
      company: {
        id: company._id,
        name: company.name,
        slug: company.slug,
      },
    });
  } catch (error) {
    console.error("Employee login error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to login employee",
    });
  }
};

// ==========================================
// CREATE EMPLOYEE
// POST /api/v1/employees
// ==========================================

export const createEmployee = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      name,
      email,
      phone,
      department,
      role,
      designation,
      salary,
      joiningDate,
      status,
      address,
      password,
    } = req.body;

    const validationError = validateEmployee(req.body, true);

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid company",
      });
    }

    // Password is optional for an employee.
    let hashedPassword;

    if (password !== undefined && password !== "") {
      if (typeof password !== "string" || password.length < 8) {
        return res.status(400).json({
          success: false,
          message: "Password must contain at least 8 characters",
        });
      }

      hashedPassword = await bcrypt.hash(password, 12);
    }

    const employeeCode = getEmployeeCode();

    const employee = await Employee.create({
      companyId,
      employeeCode,
      ...(hashedPassword ? { hashedPassword } : {}),
      name: name.trim(),
      email: email?.trim().toLowerCase() || "",
      phone: phone?.trim() || "",
      department: department?.trim() || "",
      role: role?.trim() || "",
      designation: designation?.trim() || "",
      salary: Number(salary || 0),
      joiningDate: joiningDate || "",
      status: status || "Active",
      address: address?.trim() || "",
      createdBy: req.user._id,
    });

    const employeeData = employee.toObject();

    delete employeeData.hashedPassword;

    return res.status(201).json({
      success: true,
      message: "Employee created successfully",
      employee: employeeData,
    });
  } catch (error) {
    console.error("Create employee error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Employee code already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create employee",
    });
  }
};

// ==========================================
// GET ALL EMPLOYEES
// GET /api/v1/employees
// ==========================================

export const getEmployees = async (req, res) => {
  try {
    const {
      search = "",
      department = "",
      status = "",
    } = req.query;

    const filter = {
      companyId: getCompanyId(req),
      isDeleted: false,
    };

    if (search) {
      const searchRegex = new RegExp(
        String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );

      filter.$or = [
        { name: searchRegex },
        { email: searchRegex },
        { employeeCode: searchRegex },
        { phone: searchRegex },
        { role: searchRegex },
        { designation: searchRegex },
      ];
    }

    if (department) {
      filter.department = String(department);
    }

    if (status) {
      if (!ALLOWED_STATUSES.includes(String(status))) {
        return res.status(400).json({
          success: false,
          message: "Invalid employee status filter",
        });
      }

      filter.status = String(status);
    }

    const employees = await Employee.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: employees.length,
      employees,
    });
  } catch (error) {
    console.error("Get employees error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch employees",
    });
  }
};

// ==========================================
// GET SINGLE EMPLOYEE
// GET /api/v1/employees/:id
// ==========================================

export const getEmployeeById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const employee = await Employee.findOne({
      _id: id,
      companyId: getCompanyId(req),
      isDeleted: false,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    return res.status(200).json({
      success: true,
      employee,
    });
  } catch (error) {
    console.error("Get employee error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch employee",
    });
  }
};

// ==========================================
// UPDATE EMPLOYEE
// PUT /api/v1/employees/:id
// ==========================================

export const updateEmployee = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const validationError = validateEmployee(req.body);

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    const allowedFields = [
      "name",
      "email",
      "phone",
      "department",
      "role",
      "designation",
      "salary",
      "joiningDate",
      "status",
      "address",
    ];

    const updates = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (updates.name !== undefined) {
      updates.name = updates.name.trim();
    }

    if (updates.email !== undefined) {
      updates.email = updates.email.trim().toLowerCase();
    }

    if (updates.salary !== undefined) {
      updates.salary = Number(updates.salary);
    }

    for (const field of [
      "department",
      "role",
      "designation",
      "phone",
      "address",
    ]) {
      if (updates[field] !== undefined) {
        updates[field] = updates[field].trim();
      }
    }

    // Allow admin to reset employee password through this endpoint
    if (req.body.password !== undefined) {
      if (
        typeof req.body.password !== "string" ||
        req.body.password.length < 8
      ) {
        return res.status(400).json({
          success: false,
          message: "Password must contain at least 8 characters",
        });
      }

      updates.hashedPassword = await bcrypt.hash(
        req.body.password,
        12
      );
    }

    updates.updatedBy = req.user._id;

    const employee = await Employee.findOneAndUpdate(
      {
        _id: id,
        companyId: getCompanyId(req),
        isDeleted: false,
      },
      {
        $set: updates,
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Employee updated successfully",
      employee,
    });
  } catch (error) {
    console.error("Update employee error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update employee",
    });
  }
};

// ==========================================
// DELETE EMPLOYEE (SOFT DELETE)
// DELETE /api/v1/employees/:id
// ==========================================

export const deleteEmployee = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const employee = await Employee.findOneAndUpdate(
      {
        _id: id,
        companyId: getCompanyId(req),
        isDeleted: false,
      },
      {
        $set: {
          isDeleted: true,
          status: "Inactive",
          updatedBy: req.user._id,
        },
      },
      { new: true }
    );

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Employee deleted successfully",
    });
  } catch (error) {
    console.error("Delete employee error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to delete employee",
    });
  }
};

// ==========================================
// GET EMPLOYEE ATTENDANCE
// GET /api/v1/employees/:id/attendance
// ==========================================


export const getEmployeeAttendance = async (req, res) => {
  try {
    const { id } = req.params;
    const { from, to } = req.query;

    // Validate employee ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    // Find employee
    const employee = await Employee.findOne({
      _id: id,
      companyId: getCompanyId(req),
      isDeleted: false,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    // Normalize date to YYYY-MM-DD
    const normalizeDate = (value) => {
      if (!value) return null;

      const dateString = String(value).trim();

      // Already in YYYY-MM-DD format
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
        const [year, month, day] = dateString.split("-").map(Number);

        const date = new Date(Date.UTC(year, month - 1, day));

        if (
          date.getUTCFullYear() !== year ||
          date.getUTCMonth() !== month - 1 ||
          date.getUTCDate() !== day
        ) {
          return null;
        }

        return dateString;
      }

      // Support ISO date strings
      const date = new Date(dateString);

      if (Number.isNaN(date.getTime())) {
        return null;
      }

      return date.toISOString().split("T")[0];
    };

    const normalizedFrom = from
      ? normalizeDate(from)
      : null;

    const normalizedTo = to
      ? normalizeDate(to)
      : null;

    // Validate from date
    if (from && !normalizedFrom) {
      return res.status(400).json({
        success: false,
        message: "Invalid from date. Use YYYY-MM-DD or ISO date format",
      });
    }

    // Validate to date
    if (to && !normalizedTo) {
      return res.status(400).json({
        success: false,
        message: "Invalid to date. Use YYYY-MM-DD or ISO date format",
      });
    }

    // Validate date range
    if (
      normalizedFrom &&
      normalizedTo &&
      normalizedFrom > normalizedTo
    ) {
      return res.status(400).json({
        success: false,
        message: "From date cannot be after to date",
      });
    }

    // Build attendance filter
    const filter = {
      companyId: getCompanyId(req),
      employeeId: id,
    };

    if (normalizedFrom || normalizedTo) {
      filter.date = {};

      if (normalizedFrom) {
        filter.date.$gte = normalizedFrom;
      }

      if (normalizedTo) {
        filter.date.$lte = normalizedTo;
      }
    }

    // Fetch attendance
    const attendance = await EmployeeAttendance.find(filter)
      .sort({ date: -1 })
      .lean();

    // Calculate summary
    const summary = {
      total: attendance.length,

      present: attendance.filter(
        (item) => item.status === "Present"
      ).length,

      absent: attendance.filter(
        (item) => item.status === "Absent"
      ).length,

      late: attendance.filter(
        (item) => item.status === "Late"
      ).length,

      leave: attendance.filter(
        (item) => item.status === "Leave"
      ).length,
    };

    return res.status(200).json({
      success: true,

      employee: {
        _id: employee._id,
        employeeCode: employee.employeeCode,
        name: employee.name,
      },

      summary,
      count: attendance.length,
      attendance,
    });

  } catch (error) {
    console.error("Get employee attendance error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch employee attendance",
    });
  }
};


// ==========================================
// MARK / UPDATE EMPLOYEE ATTENDANCE
// POST /api/v1/employees/:id/attendance
// ==========================================

export const markEmployeeAttendance = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const employee = await Employee.findOne({
      _id: id,
      companyId: getCompanyId(req),
      isDeleted: false,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found",
      });
    }

    const {
      date,
      checkIn = "",
      checkOut = "",
      status = "Present",
      remarks = "",
    } = req.body;

    if (!isValidDate(date)) {
      return res.status(400).json({
        success: false,
        message: "A valid date is required in YYYY-MM-DD format",
      });
    }

    if (!ALLOWED_ATTENDANCE_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid attendance status",
      });
    }

    const validTime = (value) =>
      typeof value === "string" &&
      (value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value));

    if (!validTime(checkIn) || !validTime(checkOut)) {
      return res.status(400).json({
        success: false,
        message: "Check-in and check-out must use HH:mm format",
      });
    }

    if (checkIn && checkOut && checkOut < checkIn) {
      return res.status(400).json({
        success: false,
        message: "Check-out cannot be earlier than check-in",
      });
    }

    if (status === "Absent" && (checkIn || checkOut)) {
      return res.status(400).json({
        success: false,
        message: "Absent attendance cannot have check-in or check-out times",
      });
    }

    const attendance = await EmployeeAttendance.findOneAndUpdate(
      {
        companyId: getCompanyId(req),
        employeeId: id,
        date,
      },
      {
        $set: {
          checkIn,
          checkOut,
          status,
          remarks: String(remarks).trim(),
          markedBy: req.user._id,
        },
        $setOnInsert: {
          companyId: getCompanyId(req),
          employeeId: id,
          date,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.status(200).json({
      success: true,
      message: "Attendance saved successfully",
      attendance,
    });
  } catch (error) {
    console.error("Mark employee attendance error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save employee attendance",
    });
  }
};
