import mongoose from "mongoose";

import SchoolVisit from "../models/SchoolVisit.js";
import Employee from "../models/Employee.js";
import School from "../models/School.js";

const ALLOWED_STATUSES = ["PLANNED", "VISITED", "NOT_VISITED"];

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

const isValidTime = (value) =>
  value === "" || value === undefined || value === null
    ? true
    : typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Add employee, school and class names to visit records.
const enrichVisits = async (visits, companyId) => {
  const employeeIds = [
    ...new Set(visits.map((item) => item.employeeId?.toString()).filter(Boolean)),
  ];

  const schoolIds = [
    ...new Set(visits.map((item) => item.schoolId?.toString()).filter(Boolean)),
  ];

  const [employees, schools] = await Promise.all([
    Employee.find({ _id: { $in: employeeIds }, companyId })
      .select("name employeeCode role department")
      .lean(),

    School.find({ _id: { $in: schoolIds }, companyId })
      .select("schoolName schoolCode place classes")
      .lean(),
  ]);

  const employeeMap = new Map(
    employees.map((item) => [item._id.toString(), item])
  );

  const schoolMap = new Map(
    schools.map((item) => [item._id.toString(), item])
  );

  return visits.map((visit) => {
    const data = visit.toObject ? visit.toObject() : { ...visit };

    const employee = employeeMap.get(data.employeeId?.toString());
    const school = schoolMap.get(data.schoolId?.toString());
    const schoolClass = school?.classes?.find(
      (item) => item._id.toString() === data.classId?.toString()
    );

    data.employeeName = employee?.name || "";
    data.employeeCode = employee?.employeeCode || "";
    data.schoolName = school?.schoolName || "";
    data.schoolCode = school?.schoolCode || "";
    data.className = schoolClass
      ? `${schoolClass.className} ${schoolClass.section || ""}`.trim()
      : "";

    return data;
  });
};

// =====================================================
// CREATE VISIT
// POST /api/v1/school-visits
// =====================================================

export const createSchoolVisit = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    const {
      employeeId,
      schoolId,
      classId,
      date,
      checkIn,
      checkOut,
      status,
      remarks,
    } = req.body;

    if (!employeeId || !isValidId(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid employee is required",
      });
    }

    if (!schoolId || !isValidId(schoolId)) {
      return res.status(400).json({
        success: false,
        message: "A valid school is required",
      });
    }

    if (!isValidDate(date)) {
      return res.status(400).json({
        success: false,
        message: "Date must use YYYY-MM-DD format",
      });
    }

    if (!isValidTime(checkIn) || !isValidTime(checkOut)) {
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

    const visitStatus = status || "VISITED";

    if (!ALLOWED_STATUSES.includes(visitStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid visit status",
      });
    }

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
      isDeleted: false,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found in this company",
      });
    }

    const school = await School.findOne({
      _id: schoolId,
      companyId,
      isDeleted: false,
    });

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    if (classId) {
      if (!isValidId(classId) || !school.classes.id(classId)) {
        return res.status(404).json({
          success: false,
          message: "Class not found in this school",
        });
      }
    }

    const visit = await SchoolVisit.create({
      companyId,
      employeeId,
      schoolId,
      classId: classId || null,
      date,
      checkIn: checkIn || "",
      checkOut: checkOut || "",
      status: visitStatus,
      remarks: String(remarks || "").trim(),
      createdBy: req.user._id,
    });

    const [data] = await enrichVisits([visit], companyId);

    return res.status(201).json({
      success: true,
      message: "School visit saved successfully",
      visit: data,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message:
          "This employee already has a visit to this school on this date",
      });
    }

    console.error("Create school visit error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save school visit",
    });
  }
};

// =====================================================
// GET VISITS
// GET /api/v1/school-visits
// Filters: employeeId, schoolId, classId, date, from, to, status
// =====================================================

export const getSchoolVisits = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    const {
      employeeId,
      schoolId,
      classId,
      date,
      from,
      to,
      status,
    } = req.query;

    const filter = { companyId };

    for (const [key, value] of [
      ["employeeId", employeeId],
      ["schoolId", schoolId],
      ["classId", classId],
    ]) {
      if (value) {
        if (!isValidId(value)) {
          return res.status(400).json({
            success: false,
            message: `Invalid ${key}`,
          });
        }

        filter[key] = value;
      }
    }

    if (status) {
      if (!ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid visit status",
        });
      }

      filter.status = status;
    }

    if (date) {
      if (!isValidDate(date)) {
        return res.status(400).json({
          success: false,
          message: "Date must use YYYY-MM-DD format",
        });
      }

      filter.date = date;
    }

    if (from || to) {
      if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
        return res.status(400).json({
          success: false,
          message: "Dates must use YYYY-MM-DD format",
        });
      }

      filter.date = {};

      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = to;
    }

    const visits = await SchoolVisit.find(filter).sort({
      date: -1,
      createdAt: -1,
    });

    const result = await enrichVisits(visits, companyId);

    return res.status(200).json({
      success: true,
      count: result.length,
      visits: result,
    });
  } catch (error) {
    console.error("Get school visits error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch school visits",
    });
  }
};

// =====================================================
// VISIT SUMMARY
// GET /api/v1/school-visits/summary
// Counts per employee and per school
// =====================================================

export const getSchoolVisitSummary = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    const { from, to } = req.query;

    const match = {
      companyId: new mongoose.Types.ObjectId(String(companyId)),
    };

    if (from || to) {
      if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
        return res.status(400).json({
          success: false,
          message: "Dates must use YYYY-MM-DD format",
        });
      }

      match.date = {};

      if (from) match.date.$gte = from;
      if (to) match.date.$lte = to;
    }

    const [byEmployee, bySchool] = await Promise.all([
      SchoolVisit.aggregate([
        { $match: match },
        {
          $group: {
            _id: "$employeeId",
            visits: { $sum: 1 },
            schools: { $addToSet: "$schoolId" },
          },
        },
        {
          $project: {
            employeeId: "$_id",
            visits: 1,
            schoolCount: { $size: "$schools" },
          },
        },
        { $sort: { visits: -1 } },
      ]),

      SchoolVisit.aggregate([
        { $match: match },
        {
          $group: {
            _id: "$schoolId",
            visits: { $sum: 1 },
            employees: { $addToSet: "$employeeId" },
          },
        },
        {
          $project: {
            schoolId: "$_id",
            visits: 1,
            employeeCount: { $size: "$employees" },
          },
        },
        { $sort: { visits: -1 } },
      ]),
    ]);

    const [employees, schools] = await Promise.all([
      Employee.find({
        _id: { $in: byEmployee.map((item) => item.employeeId) },
        companyId,
      })
        .select("name employeeCode")
        .lean(),

      School.find({
        _id: { $in: bySchool.map((item) => item.schoolId) },
        companyId,
      })
        .select("schoolName schoolCode")
        .lean(),
    ]);

    const employeeMap = new Map(
      employees.map((item) => [item._id.toString(), item])
    );

    const schoolMap = new Map(
      schools.map((item) => [item._id.toString(), item])
    );

    return res.status(200).json({
      success: true,
      byEmployee: byEmployee.map((item) => ({
        employeeId: item.employeeId,
        employeeName: employeeMap.get(item.employeeId.toString())?.name || "",
        employeeCode:
          employeeMap.get(item.employeeId.toString())?.employeeCode || "",
        visits: item.visits,
        schoolCount: item.schoolCount,
      })),

      bySchool: bySchool.map((item) => ({
        schoolId: item.schoolId,
        schoolName: schoolMap.get(item.schoolId.toString())?.schoolName || "",
        schoolCode: schoolMap.get(item.schoolId.toString())?.schoolCode || "",
        visits: item.visits,
        employeeCount: item.employeeCount,
      })),
    });
  } catch (error) {
    console.error("Get school visit summary error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch school visit summary",
    });
  }
};

// =====================================================
// UPDATE VISIT
// PUT /api/v1/school-visits/:id
// =====================================================

export const updateSchoolVisit = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid visit ID",
      });
    }

    const visit = await SchoolVisit.findOne({ _id: id, companyId });

    if (!visit) {
      return res.status(404).json({
        success: false,
        message: "School visit not found",
      });
    }

    const { classId, date, checkIn, checkOut, status, remarks } = req.body;

    if (date !== undefined) {
      if (!isValidDate(date)) {
        return res.status(400).json({
          success: false,
          message: "Date must use YYYY-MM-DD format",
        });
      }

      visit.date = date;
    }

    if (checkIn !== undefined) {
      if (!isValidTime(checkIn)) {
        return res.status(400).json({
          success: false,
          message: "Check-in must use HH:mm format",
        });
      }

      visit.checkIn = checkIn;
    }

    if (checkOut !== undefined) {
      if (!isValidTime(checkOut)) {
        return res.status(400).json({
          success: false,
          message: "Check-out must use HH:mm format",
        });
      }

      visit.checkOut = checkOut;
    }

    if (visit.checkIn && visit.checkOut && visit.checkOut < visit.checkIn) {
      return res.status(400).json({
        success: false,
        message: "Check-out cannot be earlier than check-in",
      });
    }

    if (status !== undefined) {
      if (!ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid visit status",
        });
      }

      visit.status = status;
    }

    if (classId !== undefined) {
      if (classId) {
        const school = await School.findOne({
          _id: visit.schoolId,
          companyId,
        });

        if (!school || !school.classes.id(classId)) {
          return res.status(404).json({
            success: false,
            message: "Class not found in this school",
          });
        }
      }

      visit.classId = classId || null;
    }

    if (remarks !== undefined) {
      visit.remarks = String(remarks).trim();
    }

    await visit.save();

    const [data] = await enrichVisits([visit], companyId);

    return res.status(200).json({
      success: true,
      message: "School visit updated successfully",
      visit: data,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message:
          "This employee already has a visit to this school on this date",
      });
    }

    console.error("Update school visit error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update school visit",
    });
  }
};

// =====================================================
// DELETE VISIT
// DELETE /api/v1/school-visits/:id
// =====================================================

export const deleteSchoolVisit = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid visit ID",
      });
    }

    const visit = await SchoolVisit.findOneAndDelete({
      _id: id,
      companyId,
    });

    if (!visit) {
      return res.status(404).json({
        success: false,
        message: "School visit not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "School visit deleted successfully",
    });
  } catch (error) {
    console.error("Delete school visit error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to delete school visit",
    });
  }
};

// =====================================================
// HELPERS FOR OTHER CONTROLLERS
// =====================================================

// Save a visit record from a daily report.
// It never overwrites a visit that a user saved by hand.
export const recordVisitFromDailyTopic = async ({
  companyId,
  employeeId,
  schoolId,
  classId,
  date,
  createdBy,
}) => {
  if (!companyId || !employeeId || !schoolId || !date) return null;

  return SchoolVisit.updateOne(
    {
      companyId,
      employeeId,
      schoolId,
      date,
    },
    {
      $setOnInsert: {
        companyId,
        employeeId,
        schoolId,
        classId: classId || null,
        date,
        status: "VISITED",
        createdBy,
      },
    },
    { upsert: true }
  );
};
