import mongoose from "mongoose";

import Leave from "../models/Leave.js";
import LeavePolicy from "../models/LeavePolicy.js";
import Employee from "../models/Employee.js";

const getCompanyId = (req) => req.companyId || req.user?.companyId;

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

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

// Days between two dates, both days included.
// Leave types are stored in upper case: "casual" becomes "CASUAL".
const normalizeType = (value) => String(value || "").trim().toUpperCase();

// Case-insensitive match for old records with another case.
const typePattern = (value) =>
  new RegExp(
    `^${normalizeType(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
    "i"
  );

const toDays = (value) => {
  const number = Number(value ?? 0);

  return Number.isFinite(number) && number >= 0 ? number : null;
};

const countDays = (fromDate, toDate) => {
  const start = Date.parse(`${fromDate}T00:00:00Z`);
  const end = Date.parse(`${toDate}T00:00:00Z`);

  return Math.floor((end - start) / 86400000) + 1;
};

const userFields = async (companyId, leaves) => {
  const employeeIds = [
    ...new Set(leaves.map((item) => item.employeeId?.toString()).filter(Boolean)),
  ];

  const employees = await Employee.find({ _id: { $in: employeeIds }, companyId })
    .select("name employeeCode department role")
    .lean();

  const map = new Map(employees.map((item) => [item._id.toString(), item]));

  return leaves.map((leave) => {
    const data = leave.toObject ? leave.toObject() : { ...leave };
    const employee = map.get(data.employeeId?.toString());

    data.leaveType = normalizeType(data.leaveType);
    data.employeeName = employee?.name || "";
    data.employeeCode = employee?.employeeCode || "";
    data.department = employee?.department || "";

    return data;
  });
};

const findEmployee = (companyId, employeeId) =>
  Employee.findOne({ _id: employeeId, companyId, isDeleted: false });

// True when an open leave of the employee uses any day of this range.
const hasOverlap = async (
  companyId,
  employeeId,
  fromDate,
  toDate,
  ignoreId
) => {
  const filter = {
    companyId,
    employeeId,
    status: { $in: ["PENDING", "APPROVED"] },
    fromDate: { $lte: toDate },
    toDate: { $gte: fromDate },
  };

  if (ignoreId) filter._id = { $ne: ignoreId };

  return Boolean(await Leave.exists(filter));
};

// Days of this leave type already used or waiting approval in one year.
const getCommittedDays = async (
  companyId,
  employeeId,
  leaveType,
  year,
  ignoreId
) => {
  const filter = {
    companyId,
    employeeId,
    leaveType: typePattern(leaveType),
    status: { $in: ["APPROVED", "PENDING"] },
    fromDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
  };

  if (ignoreId) filter._id = { $ne: ignoreId };

  const leaves = await Leave.find(filter).select("days").lean();

  return leaves.reduce((sum, item) => sum + Number(item.days || 0), 0);
};

// Balance check against the policy of the leave type.
// A policy with 0 days per year means no limit.
const checkBalance = async (
  companyId,
  employeeId,
  policy,
  fromDate,
  days,
  ignoreId
) => {
  if (!policy || Number(policy.daysPerYear) <= 0) return "";

  const year = Number(fromDate.slice(0, 4));

  const committed = await getCommittedDays(
    companyId,
    employeeId,
    policy.leaveType,
    year,
    ignoreId
  );

  const remaining = Math.max(Number(policy.daysPerYear) - committed, 0);

  if (days > remaining) {
    return `This leave type allows ${policy.daysPerYear} days in ${year}. Only ${remaining} day(s) left, but you asked for ${days} day(s).`;
  }

  return "";
};

const checkLeaveInput = (leaveType, fromDate, toDate) => {
  if (!leaveType || !String(leaveType).trim()) {
    return "Leave type is required";
  }

  if (!isValidDate(fromDate) || !isValidDate(toDate)) {
    return "Dates must use YYYY-MM-DD format";
  }

  if (toDate < fromDate) {
    return "End date cannot be before the start date";
  }

  if (countDays(fromDate, toDate) > 366) {
    return "A leave cannot be longer than 366 days";
  }

  return "";
};

// Balance of one employee for one year.
const buildBalance = async (companyId, employeeId, year) => {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;

  const [policies, leaves] = await Promise.all([
    LeavePolicy.find({ companyId, isActive: true }).sort({ name: 1 }).lean(),

    Leave.find({
      companyId,
      employeeId,
      status: { $in: ["PENDING", "APPROVED"] },
      fromDate: { $gte: from, $lte: to },
    })
      .select("leaveType days status")
      .lean(),
  ]);

  const types = [
    ...new Set([
      ...policies.map((item) => normalizeType(item.leaveType)),
      ...leaves.map((item) => normalizeType(item.leaveType)),
    ]),
  ];

  const sumDays = (leaveType, status) =>
    leaves
      .filter(
        (item) =>
          normalizeType(item.leaveType) === leaveType && item.status === status
      )
      .reduce((sum, item) => sum + Number(item.days || 0), 0);

  const balances = types.map((leaveType) => {
    const policy = policies.find(
      (item) => normalizeType(item.leaveType) === leaveType
    );

    const entitled = policy ? Number(policy.daysPerYear || 0) : 0;
    const used = sumDays(leaveType, "APPROVED");
    const pending = sumDays(leaveType, "PENDING");

    return {
      leaveType,
      name: policy?.name || leaveType,
      paidLeave: policy ? policy.paidLeave : true,
      entitled,
      used,
      pending,
      remaining: Math.max(entitled - used - pending, 0),
    };
  });

  return { year, balances };
};

// =====================================================
// POST /api/v1/leaves  - Apply for leave
// =====================================================

export const applyLeave = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const { employeeId, leaveType, fromDate, toDate, reason } = req.body;

    if (!employeeId || !isValidId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employee is required",
      });
    }

    const inputError = checkLeaveInput(leaveType, fromDate, toDate);

    if (inputError) {
      return res.status(400).json({ success: false, message: inputError });
    }

    const employee = await findEmployee(companyId, employeeId);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found in this company",
      });
    }

    if (await hasOverlap(companyId, employeeId, fromDate, toDate)) {
      return res.status(409).json({
        success: false,
        message: "This employee already has a leave on these dates",
      });
    }

    const policy = await LeavePolicy.findOne({
      companyId,
      leaveType: typePattern(leaveType),
    });

    const days = countDays(fromDate, toDate);

    if (
      policy &&
      policy.maxDaysPerApplication > 0 &&
      days > policy.maxDaysPerApplication
    ) {
      return res.status(400).json({
        success: false,
        message: `This leave type allows at most ${policy.maxDaysPerApplication} days per application`,
      });
    }

    const balanceError = await checkBalance(
      companyId,
      employeeId,
      policy,
      fromDate,
      days
    );

    if (balanceError) {
      return res.status(400).json({
        success: false,
        message: balanceError,
      });
    }

    const leave = await Leave.create({
      companyId,
      employeeId,
      leaveType: normalizeType(leaveType),
      fromDate,
      toDate,
      days,
      reason: String(reason || "").trim(),
      status: "PENDING",
      appliedBy: req.user._id,
    });

    const [data] = await userFields(companyId, [leave]);

    return res.status(201).json({
      success: true,
      message: "Leave application submitted successfully",
      leave: data,
    });
  } catch (error) {
    console.error("Apply leave error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to apply for leave",
    });
  }
};

// =====================================================
// GET /api/v1/leaves
// Filters: employeeId, status, leaveType, from, to
// =====================================================


export const getLeaves = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      employeeId,
      status,
      leaveType,
      from,
      to,
      page = 1,
      limit = 10,
    } = req.query;

    // Pagination
    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageLimit = Math.min(
      100,
      Math.max(1, parseInt(limit, 10) || 10)
    );
    const skip = (currentPage - 1) * pageLimit;

    const filter = { companyId };

    if (employeeId) {
      if (!isValidId(employeeId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid employee ID",
        });
      }

      filter.employeeId = employeeId;
    }

    if (status) {
      const allowed = [
        "PENDING",
        "APPROVED",
        "REJECTED",
        "CANCELLED",
      ];

      if (!allowed.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid leave status",
        });
      }

      filter.status = status;
    }

    if (leaveType) {
      filter.leaveType = typePattern(leaveType);
    }

    if (from || to) {
      if (
        (from && !isValidDate(from)) ||
        (to && !isValidDate(to))
      ) {
        return res.status(400).json({
          success: false,
          message: "Dates must use YYYY-MM-DD format",
        });
      }

      filter.fromDate = {};

      if (from) filter.fromDate.$gte = from;
      if (to) filter.fromDate.$lte = to;
    }

    // Fetch paginated records and total count
    const [leaves, totalRecords] = await Promise.all([
      Leave.find(filter)
        .sort({
          fromDate: -1,
          createdAt: -1,
        })
        .skip(skip)
        .limit(pageLimit)
        .lean(),

      Leave.countDocuments(filter),
    ]);

    const result = await userFields(companyId, leaves);

    const totalPages = Math.ceil(totalRecords / pageLimit);

    return res.status(200).json({
      success: true,
      count: result.length,
      pagination: {
        totalRecords,
        currentPage,
        totalPages,
        pageLimit,
        hasNextPage: currentPage < totalPages,
        hasPrevPage: currentPage > 1,
      },
      leaves: result,
    });
  } catch (error) {
    console.error("Get leaves error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch leaves",
    });
  }
};


// =====================================================
// GET /api/v1/leaves/:id
// =====================================================

export const getLeaveById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid leave ID",
      });
    }

    const leave = await Leave.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!leave) {
      return res.status(404).json({
        success: false,
        message: "Leave not found",
      });
    }

    const [data] = await userFields(companyId, [leave]);

    return res.status(200).json({ success: true, leave: data });
  } catch (error) {
    console.error("Get leave error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch leave",
    });
  }
};

// =====================================================
// PUT /api/v1/leaves/:id
// Only a pending leave can be changed.
// =====================================================

export const updateLeave = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid leave ID",
      });
    }

    const leave = await Leave.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!leave) {
      return res.status(404).json({
        success: false,
        message: "Leave not found",
      });
    }

    if (leave.status !== "PENDING") {
      return res.status(400).json({
        success: false,
        message: "Only a pending leave can be changed",
      });
    }

    const { leaveType, fromDate, toDate, reason } = req.body;

    const nextType =
      leaveType !== undefined ? normalizeType(leaveType) : leave.leaveType;

    const nextFrom = fromDate !== undefined ? fromDate : leave.fromDate;
    const nextTo = toDate !== undefined ? toDate : leave.toDate;

    const inputError = checkLeaveInput(nextType, nextFrom, nextTo);

    if (inputError) {
      return res.status(400).json({ success: false, message: inputError });
    }

    if (
      await hasOverlap(
        companyId,
        leave.employeeId.toString(),
        nextFrom,
        nextTo,
        leave._id
      )
    ) {
      return res.status(409).json({
        success: false,
        message: "This employee already has a leave on these dates",
      });
    }

    const policy = await LeavePolicy.findOne({
      companyId,
      leaveType: typePattern(nextType),
    });

    const days = countDays(nextFrom, nextTo);

    if (
      policy &&
      policy.maxDaysPerApplication > 0 &&
      days > policy.maxDaysPerApplication
    ) {
      return res.status(400).json({
        success: false,
        message: `This leave type allows at most ${policy.maxDaysPerApplication} days per application`,
      });
    }

    const balanceError = await checkBalance(
      companyId,
      leave.employeeId.toString(),
      policy,
      nextFrom,
      days,
      leave._id
    );

    if (balanceError) {
      return res.status(400).json({
        success: false,
        message: balanceError,
      });
    }

    leave.leaveType = nextType;
    leave.fromDate = nextFrom;
    leave.toDate = nextTo;
    leave.days = days;

    if (reason !== undefined) leave.reason = String(reason).trim();

    await leave.save();

    const [data] = await userFields(companyId, [leave]);

    return res.status(200).json({
      success: true,
      message: "Leave updated successfully",
      leave: data,
    });
  } catch (error) {
    console.error("Update leave error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update leave",
    });
  }
};

// Shared handler for approve, reject and cancel.
const setLeaveStatus = ({ status, allowedFrom, action, message, onSave }) =>
  async (req, res) => {
    try {
      const companyId = getCompanyId(req);

      if (!isValidId(req.params.id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid leave ID",
        });
      }

      const leave = await Leave.findOne({
        _id: req.params.id,
        companyId,
      });

      if (!leave) {
        return res.status(404).json({
          success: false,
          message: "Leave not found",
        });
      }

      if (!allowedFrom.includes(leave.status)) {
        return res.status(400).json({
          success: false,
          message: `This leave is already ${leave.status.toLowerCase()}`,
        });
      }

      leave.status = status;

      if (status === "APPROVED" || status === "REJECTED") {
        leave.approvedBy = req.user._id;
        leave.approvedAt = new Date();
      }

      if (onSave) onSave(leave, req.body || {});

      await leave.save();

      const [data] = await userFields(companyId, [leave]);

      return res.status(200).json({ success: true, message, leave: data });
    } catch (error) {
      console.error(`Unable to ${action} leave:`, error);

      return res.status(500).json({
        success: false,
        message: `Unable to ${action} leave`,
      });
    }
  };

// =====================================================
// PATCH /api/v1/leaves/:id/approve
// =====================================================

export const approveLeave = setLeaveStatus({
  status: "APPROVED",
  allowedFrom: ["PENDING"],
  action: "approve",
  message: "Leave approved successfully",
  onSave: (leave, body) => {
    if (body.remarks !== undefined) {
      leave.remarks = String(body.remarks).trim();
    }
  },
});

// =====================================================
// PATCH /api/v1/leaves/:id/reject
// =====================================================

export const rejectLeave = setLeaveStatus({
  status: "REJECTED",
  allowedFrom: ["PENDING"],
  action: "reject",
  message: "Leave rejected",
  onSave: (leave, body) => {
    leave.rejectionReason = String(body.reason || "").trim();
  },
});

// =====================================================
// PATCH /api/v1/leaves/:id/cancel
// =====================================================

export const cancelLeave = setLeaveStatus({
  status: "CANCELLED",
  allowedFrom: ["PENDING", "APPROVED"],
  action: "cancel",
  message: "Leave cancelled",
  onSave: (leave, body) => {
    if (body.reason !== undefined) {
      leave.remarks = String(body.reason).trim();
    }
  },
});

// =====================================================
// GET /api/v1/leaves/employee/:employeeId
// =====================================================

export const getEmployeeLeaves = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { employeeId } = req.params;

    if (!isValidId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const employee = await findEmployee(companyId, employeeId);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found in this company",
      });
    }

    const year = Number(req.query.year) || new Date().getFullYear();

    const leaves = await Leave.find({ companyId, employeeId }).sort({
      fromDate: -1,
    });

    const result = await userFields(companyId, leaves);

    const balance = await buildBalance(companyId, employeeId, year);

    return res.status(200).json({
      success: true,
      employee: {
        _id: employee._id,
        name: employee.name,
        employeeCode: employee.employeeCode,
      },
      count: result.length,
      leaves: result,
      balance: balance.balances,
    });
  } catch (error) {
    console.error("Get employee leaves error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch employee leaves",
    });
  }
};

// =====================================================
// GET /api/v1/leaves/balance/:employeeId
// =====================================================

export const getLeaveBalance = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { employeeId } = req.params;

    if (!isValidId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const employee = await findEmployee(companyId, employeeId);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found in this company",
      });
    }

    const year = Number(req.query.year) || new Date().getFullYear();

    const balance = await buildBalance(companyId, employeeId, year);

    const used = balance.balances.reduce((sum, item) => sum + item.used, 0);
    const pending = balance.balances.reduce(
      (sum, item) => sum + item.pending,
      0
    );

    return res.status(200).json({
      success: true,
      employeeId,
      year: balance.year,
      used,
      pending,
      balances: balance.balances,
    });
  } catch (error) {
    console.error("Get leave balance error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch leave balance",
    });
  }
};

// =====================================================
// POST /api/v1/leaves/policies
// =====================================================

export const createLeavePolicy = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      name,
      leaveType,
      daysPerYear,
      maxDaysPerApplication,
      carryForward,
      paidLeave,
      requiresApproval,
      description,
      isActive,
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({
        success: false,
        message: "Policy name is required",
      });
    }

    if (!leaveType || !String(leaveType).trim()) {
      return res.status(400).json({
        success: false,
        message: "Leave type is required",
      });
    }

    const days = toDays(daysPerYear);
    const maxDays = toDays(maxDaysPerApplication);

    if (days === null || maxDays === null) {
      return res.status(400).json({
        success: false,
        message: "Days must be zero or more",
      });
    }

    const alreadyExists = await LeavePolicy.exists({
      companyId,
      leaveType: typePattern(leaveType),
    });

    if (alreadyExists) {
      return res.status(409).json({
        success: false,
        message: "A policy for this leave type already exists",
      });
    }

    const policy = await LeavePolicy.create({
      companyId,
      name: String(name).trim(),
      leaveType: normalizeType(leaveType),
      daysPerYear: days,
      maxDaysPerApplication: maxDays,
      carryForward: Boolean(carryForward),
      paidLeave: paidLeave === undefined ? true : Boolean(paidLeave),
      requiresApproval:
        requiresApproval === undefined ? true : Boolean(requiresApproval),
      description: String(description || "").trim(),
      isActive: isActive === undefined ? true : Boolean(isActive),
      createdBy: req.user._id,
    });

    return res.status(201).json({
      success: true,
      message: "Leave policy created successfully",
      policy,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A policy for this leave type already exists",
      });
    }

    console.error("Create leave policy error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create leave policy",
    });
  }
};

// =====================================================
// GET /api/v1/leaves/policies
// =====================================================

export const getLeavePolicies = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const filter = { companyId };

    if (req.query.active === "true") filter.isActive = true;

    const policies = await LeavePolicy.find(filter).sort({ name: 1 });

    return res.status(200).json({
      success: true,
      count: policies.length,
      policies,
    });
  } catch (error) {
    console.error("Get leave policies error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch leave policies",
    });
  }
};

// =====================================================
// PUT /api/v1/leaves/policies/:id
// =====================================================

export const updateLeavePolicy = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid policy ID",
      });
    }

    const policy = await LeavePolicy.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!policy) {
      return res.status(404).json({
        success: false,
        message: "Leave policy not found",
      });
    }

    const {
      name,
      leaveType,
      daysPerYear,
      maxDaysPerApplication,
      carryForward,
      paidLeave,
      requiresApproval,
      description,
      isActive,
    } = req.body;

    if (name !== undefined) policy.name = String(name).trim();

    if (leaveType !== undefined) {
      const nextType = normalizeType(leaveType);

      const alreadyExists = await LeavePolicy.exists({
        companyId,
        _id: { $ne: policy._id },
        leaveType: typePattern(nextType),
      });

      if (alreadyExists) {
        return res.status(409).json({
          success: false,
          message: "A policy for this leave type already exists",
        });
      }

      policy.leaveType = nextType;
    }

    for (const [key, value] of [
      ["daysPerYear", daysPerYear],
      ["maxDaysPerApplication", maxDaysPerApplication],
    ]) {
      if (value !== undefined) {
        const number = toDays(value);

        if (number === null) {
          return res.status(400).json({
            success: false,
            message: "Days must be zero or more",
          });
        }

        policy[key] = number;
      }
    }

    for (const [key, value] of [
      ["carryForward", carryForward],
      ["paidLeave", paidLeave],
      ["requiresApproval", requiresApproval],
      ["isActive", isActive],
    ]) {
      if (value !== undefined) policy[key] = Boolean(value);
    }

    if (description !== undefined) {
      policy.description = String(description).trim();
    }

    await policy.save();

    return res.status(200).json({
      success: true,
      message: "Leave policy updated successfully",
      policy,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A policy for this leave type already exists",
      });
    }

    console.error("Update leave policy error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update leave policy",
    });
  }
};
