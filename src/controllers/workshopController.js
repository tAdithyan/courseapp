import mongoose from "mongoose";

import Workshop from "../models/Workshop.js";

import {
  InventoryError,
  errorStatus,
  escapeRegex,
  getCompanyId,
  isValidDate,
  isValidId,
  round2,
  todayString,
  toNumber,
} from "../utils/inventory.js";

const fail = (res, error, fallback) => {
  console.error(fallback, error);

  return res.status(errorStatus(error)).json({
    success: false,
    message: error.message || fallback,
  });
};

// Student totals for one workshop.
const withTotals = (workshop) => {
  const students = workshop.students || [];

  return {
    ...workshop,
    totalStudents: students.length,
    attendedCount: students.filter((student) => student.attended).length,
    repeatCount: students.filter((student) => student.repeatCustomer).length,
    totalFees: round2(
      students.reduce((sum, student) => sum + Number(student.fees || 0), 0)
    ),
  };
};

const lastMonths = (count) => {
  const months = [];
  const now = new Date();

  for (let index = count - 1; index >= 0; index--) {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);

    months.push(
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
    );
  }

  return months;
};

const readStudents = (students) => {
  if (students === undefined) return undefined;

  if (!Array.isArray(students)) {
    throw new InventoryError("Students must be a list", 400);
  }

  if (students.length > 500) {
    throw new InventoryError(
      "One workshop can hold at most 500 students",
      400
    );
  }

  return students.map((student) => {
    const name = String(student?.name || "").trim();

    if (!name) {
      throw new InventoryError("Every student needs a name", 400);
    }

    const fees = toNumber(student?.fees, 0);

    if (!Number.isFinite(fees) || fees < 0) {
      throw new InventoryError(
        `Fees of ${name} must be zero or more`,
        400
      );
    }

    return {
      name,
      contact: String(student?.contact || "").trim(),
      attended: student?.attended !== false,
      repeatCustomer: Boolean(student?.repeatCustomer),
      fees: round2(fees),
    };
  });
};

const readCommon = (body, existing = {}) => {
  const title =
    body.title !== undefined
      ? String(body.title).trim()
      : String(existing.title || "").trim();

  if (!title) throw new InventoryError("Workshop name is required", 400);

  const date = body.date !== undefined ? body.date : existing.date;

  if (!isValidDate(date)) {
    throw new InventoryError("Workshop date must use YYYY-MM-DD", 400);
  }

  return {
    title,
    date,
    location:
      body.location !== undefined
        ? String(body.location).trim()
        : existing.location || "",
    notes:
      body.notes !== undefined
        ? String(body.notes).trim()
        : existing.notes || "",
  };
};

// =====================================================
// POST /api/v1/workshops
// =====================================================

export const createWorkshop = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const common = readCommon(req.body);
    const students = readStudents(req.body.students) || [];

    const workshop = await Workshop.create({
      companyId,
      ...common,
      students,
      createdBy: req.user?._id || null,
    });

    return res.status(201).json({
      success: true,
      message: "Workshop created successfully",
      workshop: withTotals(workshop.toObject()),
    });
  } catch (error) {
    return fail(res, error, "Unable to create workshop");
  }
};

// =====================================================
// GET /api/v1/workshops
// Filters: search, from, to, page, limit
// =====================================================

export const getWorkshops = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      search,
      from,
      to,
      page = 1,
      limit = 10,
    } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

    const filter = { companyId };

    if (search && String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");

      filter.$or = [{ title: pattern }, { "students.name": pattern }];
    }

    if (from || to) {
      if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
        return res.status(400).json({
          success: false,
          message: "Dates must use YYYY-MM-DD",
        });
      }

      filter.date = {};

      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = to;
    }

    const [workshops, totalRecords, summaryRows] = await Promise.all([
      Workshop.find(filter)
        .sort({ date: -1, createdAt: -1 })
        .skip((currentPage - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      Workshop.countDocuments(filter),

      Workshop.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            workshops: { $sum: 1 },
            students: {
              $sum: { $size: { $ifNull: ["$students", []] } },
            },
            attended: {
              $sum: {
                $size: {
                  $filter: {
                    input: { $ifNull: ["$students", []] },
                    as: "student",
                    cond: { $eq: ["$$student.attended", true] },
                  },
                },
              },
            },
            repeat: {
              $sum: {
                $size: {
                  $filter: {
                    input: { $ifNull: ["$students", []] },
                    as: "student",
                    cond: { $eq: ["$$student.repeatCustomer", true] },
                  },
                },
              },
            },
            totalFees: { $sum: { $sum: "$students.fees" } },
          },
        },
      ]),
    ]);

    const totalPages = Math.ceil(totalRecords / pageLimit);

    return res.status(200).json({
      success: true,
      count: workshops.length,
      pagination: {
        totalRecords,
        currentPage,
        totalPages,
        pageLimit,
        hasNextPage: currentPage < totalPages,
        hasPrevPage: currentPage > 1,
      },
      summary: summaryRows[0] || {
        workshops: 0,
        students: 0,
        attended: 0,
        repeat: 0,
        totalFees: 0,
      },
      workshops: workshops.map(withTotals),
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch workshops");
  }
};

// =====================================================
// GET /api/v1/workshops/summary
// Cards, last 6 months fees and recent workshops.
// =====================================================

export const getWorkshopSummary = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const objectId = new mongoose.Types.ObjectId(String(companyId));
    const today = todayString();
    const thisMonth = today.slice(0, 7);

    const months = lastMonths(6);

    const [cardRows, monthRows, recent] = await Promise.all([
      Workshop.aggregate([
        { $match: { companyId: objectId } },
        {
          $group: {
            _id: null,
            workshops: { $sum: 1 },
            students: { $sum: { $size: { $ifNull: ["$students", []] } } },
            attended: {
              $sum: {
                $size: {
                  $filter: {
                    input: { $ifNull: ["$students", []] },
                    as: "student",
                    cond: { $eq: ["$$student.attended", true] },
                  },
                },
              },
            },
            repeat: {
              $sum: {
                $size: {
                  $filter: {
                    input: { $ifNull: ["$students", []] },
                    as: "student",
                    cond: { $eq: ["$$student.repeatCustomer", true] },
                  },
                },
              },
            },
            totalFees: { $sum: { $sum: "$students.fees" } },
            thisMonthFees: {
              $sum: {
                $cond: [
                  { $eq: [{ $substr: ["$date", 0, 7] }, thisMonth] },
                  { $sum: "$students.fees" },
                  0,
                ],
              },
            },
          },
        },
      ]),

      Workshop.aggregate([
        { $match: { companyId: objectId } },
        {
          $group: {
            _id: { $substr: ["$date", 0, 7] },
            fees: { $sum: { $sum: "$students.fees" } },
            workshops: { $sum: 1 },
          },
        },
      ]),

      Workshop.find({ companyId })
        .sort({ date: -1, createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const monthMap = new Map(monthRows.map((row) => [row._id, row]));

    return res.status(200).json({
      success: true,
      summary: {
        cards: cardRows[0] || {
          workshops: 0,
          students: 0,
          attended: 0,
          repeat: 0,
          totalFees: 0,
          thisMonthFees: 0,
        },
        monthly: months.map((month) => ({
          month,
          fees: monthMap.get(month)?.fees || 0,
          workshops: monthMap.get(month)?.workshops || 0,
        })),
        recent: recent.map(withTotals),
      },
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch workshop summary");
  }
};

// =====================================================
// GET /api/v1/workshops/:id
// =====================================================

export const getWorkshopById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid workshop ID",
      });
    }

    const workshop = await Workshop.findOne({
      _id: req.params.id,
      companyId,
    }).lean();

    if (!workshop) {
      return res.status(404).json({
        success: false,
        message: "Workshop not found",
      });
    }

    return res.status(200).json({
      success: true,
      workshop: withTotals(workshop),
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch workshop");
  }
};

// =====================================================
// PUT /api/v1/workshops/:id
// =====================================================

export const updateWorkshop = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid workshop ID",
      });
    }

    const workshop = await Workshop.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!workshop) {
      return res.status(404).json({
        success: false,
        message: "Workshop not found",
      });
    }

    const common = readCommon(req.body, workshop.toObject());
    const students = readStudents(req.body.students);

    workshop.set({
      ...common,
      ...(students !== undefined ? { students } : {}),
      updatedBy: req.user?._id || null,
    });

    await workshop.save();

    return res.status(200).json({
      success: true,
      message: "Workshop updated successfully",
      workshop: withTotals(workshop.toObject()),
    });
  } catch (error) {
    return fail(res, error, "Unable to update workshop");
  }
};

// =====================================================
// DELETE /api/v1/workshops/:id
// =====================================================

export const deleteWorkshop = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid workshop ID",
      });
    }

    const workshop = await Workshop.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!workshop) {
      return res.status(404).json({
        success: false,
        message: "Workshop not found",
      });
    }

    await workshop.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Workshop deleted successfully",
    });
  } catch (error) {
    return fail(res, error, "Unable to delete workshop");
  }
};
