
import mongoose from "mongoose";
import School from "../models/School.js";
import Student from "../models/Student.js";
import Course from "../models/Course.js";
import DailyTopic from "../models/DailyTopic.js";
import Employee from "../models/Employee.js";
import { recordVisitFromDailyTopic } from "./schoolVisitController.js";
import { generateNextStudentCode } from "./studentController.js";

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const getCompanyId = (req) => req.user?.companyId;

const isValidDate = (date) =>
  typeof date === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !Number.isNaN(Date.parse(`${date}T00:00:00.000Z`));

const getSchool = async (schoolId, companyId) => {
  if (!isValidId(schoolId)) return null;

  return School.findOne({
    _id: schoolId,
    companyId,
    isDeleted: false,
  });
};

const getClass = (school, classId) => {
  if (!isValidId(classId)) return null;

  return school.classes.id(classId);
};

const allowedCompletionStatuses = [
  "COMPLETED",
  "PARTIALLY_COMPLETED",
  "NOT_CONDUCTED",
];

const allowedPaymentMethods = [
  "CASH",
  "UPI",
  "BANK_TRANSFER",
  "CHEQUE",
  "OTHER",
];

// =====================================================
// SCHOOL CRUD
// =====================================================

// CREATE SCHOOL
export const createSchool = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    const {
      schoolName,
      schoolCode,
      place,
      address,
      contactPerson,
      phone,
      email,
      remarks,
    } = req.body;

    if (!schoolName || !schoolCode || !place) {
      return res.status(400).json({
        success: false,
        message: "School name, school code and place are required",
      });
    }

    const normalizedCode = schoolCode.trim().toUpperCase();

    const existingSchool = await School.findOne({
      companyId,
      schoolCode: normalizedCode,
    });

    if (existingSchool) {
      return res.status(409).json({
        success: false,
        message: "School code already exists",
      });
    }

    const school = await School.create({
      companyId,
      schoolName,
      schoolCode: normalizedCode,
      place,
      address,
      contactPerson,
      phone,
      email,
      remarks,
    });

    return res.status(201).json({
      success: true,
      message: "School created successfully",
      school,
    });
  } catch (error) {
    console.error("Create school error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// GET ALL SCHOOLS
export const getAllSchools = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    const { search, status } = req.query;

    const filter = {
      companyId,
      isDeleted: false,
    };

    if (status) {
      if (!["ACTIVE", "INACTIVE"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid school status",
        });
      }

      filter.status = status;
    }

    if (search) {
      const regex = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );

      filter.$or = [
        { schoolName: regex },
        { schoolCode: regex },
        { place: regex },
      ];
    }

    const schools = await School.find(filter).sort({
      createdAt: -1,
    });

    const allStudentIds = schools.flatMap((school) =>
      (school.classes || []).flatMap((c) =>
        (c.students || []).map((entry) => entry.studentId)
      )
    );

    const enrolledStudents = allStudentIds.length
      ? await Student.find({
          _id: { $in: allStudentIds },
          companyId,
          isDeleted: false,
        })
          .select("installments")
          .lean()
      : [];

    const studentInstMap = new Map(
      enrolledStudents.map((s) => [String(s._id), s.installments || []])
    );

    const result = schools.map((school) => {
      const data = school.toObject();

      data.totalStudents = school.classes.reduce(
        (total, item) => total + (item.studentCount || 0),
        0
      );

      data.totalClasses = school.classes.length;

      const collectedFeePayments = school.feeCollections.reduce(
        (total, item) => total + Number(item.amount || 0),
        0
      );
      const collectedInstallmentPayments = school.classes.reduce(
        (total, classItem) => {
          const classLevelPaid = (classItem.installments || []).reduce(
            (classTotal, installment) =>
              classTotal + Number(installment.paidAmount || 0),
            0
          );
          const effectiveCourseId = String(classItem.courseId || classItem._id);
          const studentLevelPaid = (classItem.students || []).reduce(
            (stuSum, entry) => {
              const insts = studentInstMap.get(String(entry.studentId)) || [];
              return (
                stuSum +
                insts
                  .filter((i) => String(i.courseId) === effectiveCourseId)
                  .reduce((iSum, i) => iSum + Number(i.paidAmount || 0), 0)
              );
            },
            0
          );
          return total + classLevelPaid + studentLevelPaid;
        },
        0
      );

      data.totalFeesCollected =
        collectedFeePayments + collectedInstallmentPayments;

      return data;
    });

    return res.status(200).json({
      success: true,
      count: result.length,
      schools: result,
    });
  } catch (error) {
    console.error("Get schools error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// GET SINGLE SCHOOL
export const getSchoolById = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.id,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const data = school.toObject();

    data.totalStudents = school.classes.reduce(
      (total, item) => total + (item.studentCount || 0),
      0
    );

    data.totalClasses = school.classes.length;

    const collectedFeePayments = school.feeCollections.reduce(
      (total, item) => total + Number(item.amount || 0),
      0
    );
    const collectedInstallmentPayments = school.classes.reduce(
      (total, classItem) =>
        total +
        (classItem.installments || []).reduce(
          (classTotal, installment) =>
            classTotal + Number(installment.paidAmount || 0),
          0
        ),
      0
    );

    data.totalFeesCollected =
      collectedFeePayments + collectedInstallmentPayments;

    return res.status(200).json({
      success: true,
      school: data,
    });
  } catch (error) {
    console.error("Get school error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// UPDATE SCHOOL
export const updateSchool = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.id,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const allowedFields = [
      "schoolName",
      "schoolCode",
      "place",
      "address",
      "contactPerson",
      "phone",
      "email",
      "status",
      "remarks",
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        school[field] =
          field === "schoolCode"
            ? String(req.body[field]).trim().toUpperCase()
            : req.body[field];
      }
    }

    if (
      !["ACTIVE", "INACTIVE"].includes(school.status)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid school status",
      });
    }

    if (req.body.schoolCode !== undefined) {
      const duplicate = await School.findOne({
        companyId: school.companyId,
        schoolCode: school.schoolCode,
        _id: { $ne: school._id },
        isDeleted: false,
      });

      if (duplicate) {
        return res.status(409).json({
          success: false,
          message: "School code already exists",
        });
      }
    }

    await school.save();

    return res.status(200).json({
      success: true,
      message: "School updated successfully",
      school,
    });
  } catch (error) {
    console.error("Update school error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// DELETE SCHOOL (SOFT DELETE)
export const deleteSchool = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.id,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    school.isDeleted = true;
    school.status = "INACTIVE";

    await school.save();

    return res.status(200).json({
      success: true,
      message: "School deleted successfully",
    });
  } catch (error) {
    console.error("Delete school error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// CLASS MANAGEMENT (EMBEDDED IN SCHOOL)
// =====================================================

// ADD CLASS
export const addSchoolClass = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.schoolId,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const {
      className,
      section,
      studentCount,
      courseId,
      instructorId,
      startDate,
      endDate,
      remarks,
      coursefee
    } = req.body;

    if (!className) {
      return res.status(400).json({
        success: false,
        message: "Class name is required",
      });
    }

    const duplicate = school.classes.some(
      (item) =>
        item.className.toLowerCase() ===
          String(className).trim().toLowerCase() &&
        item.section.toLowerCase() ===
          String(section || "").trim().toLowerCase() &&
        item.status !== "INACTIVE"
    );

    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "This class and section already exist",
      });
    }

    school.classes.push({
      className,
      section,
      studentCount,
      courseId: courseId || null,
      instructorId: instructorId || null,
      startDate,
      endDate,
      remarks,
      coursefee: coursefee || 0,
    });

    await school.save();

    return res.status(201).json({
      success: true,
      message: "Class added successfully",
      classes: school.classes,
      school,
    });
  } catch (error) {
    console.error("Add school class error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// GET SCHOOL CLASSES
export const getSchoolClasses = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.schoolId,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    return res.status(200).json({
      success: true,
      count: school.classes.length,
      totalStudents: school.classes.reduce(
        (total, item) => total + (item.studentCount || 0),
        0
      ),
      classes: school.classes,
    });
  } catch (error) {
    console.error("Get classes error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// UPDATE CLASS
export const updateSchoolClass = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.schoolId,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const schoolClass = getClass(school, req.params.classId);

    if (!schoolClass) {
      return res.status(404).json({
        success: false,
        message: "Class not found",
      });
    }

    const allowedFields = [
      "className",
      "section",
      "studentCount",
      "courseId",
      "instructorId",
      "startDate",
      "endDate",
      "status",
      "remarks",
      "coursefee"
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        schoolClass[field] = req.body[field];
      }
    }

    await school.save();

    return res.status(200).json({
      success: true,
      message: "Class updated successfully",
      schoolClass,
    });
  } catch (error) {
    console.error("Update class error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// DELETE CLASS
export const deleteSchoolClass = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.schoolId,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const schoolClass = getClass(school, req.params.classId);

    if (!schoolClass) {
      return res.status(404).json({
        success: false,
        message: "Class not found",
      });
    }

    const hasReports = await DailyTopic.exists({
      companyId: school.companyId,
      schoolId: school._id,
      classId: schoolClass._id,
    });

    if (hasReports) {
      return res.status(409).json({
        success: false,
        message:
          "This class has daily topic reports. Mark it inactive instead of deleting it.",
      });
    }

    schoolClass.deleteOne();

    await school.save();

    return res.status(200).json({
      success: true,
      message: "Class deleted successfully",
    });
  } catch (error) {
    console.error("Delete class error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// FEE COLLECTION (EMBEDDED IN SCHOOL)
// =====================================================

// ADD FEE COLLECTION
export const addSchoolFee = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.schoolId,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const {
      amount,
      collectedDate,
      classId,
      paymentMethod,
      transactionReference,
      receiptNumber,
      remarks,
    } = req.body;

    if (
      amount === undefined ||
      !Number.isFinite(Number(amount)) ||
      Number(amount) <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid fee amount is required",
      });
    }

    if (
      paymentMethod &&
      !allowedPaymentMethods.includes(paymentMethod)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment method",
      });
    }

    if (collectedDate && Number.isNaN(Date.parse(collectedDate))) {
      return res.status(400).json({
        success: false,
        message: "Invalid collection date",
      });
    }

    if (classId && !getClass(school, classId)) {
      return res.status(404).json({
        success: false,
        message: "Class not found in this school",
      });
    }

    school.feeCollections.push({
      amount: Number(amount),
      collectedDate: collectedDate || new Date(),
      classId: classId || null,
      paymentMethod: paymentMethod || "CASH",
      transactionReference,
      receiptNumber,
      remarks,
    });

    await school.save();

    const fee = school.feeCollections[
      school.feeCollections.length - 1
    ];

    return res.status(201).json({
      success: true,
      message: "Fee collected successfully",
      fee,
      totalFeesCollected: school.feeCollections.reduce(
        (total, item) => total + item.amount,
        0
      ),
    });
  } catch (error) {
    console.error("Add school fee error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// GET FEE COLLECTIONS
export const getSchoolFees = async (req, res) => {
  try {



    const school = await getSchool(
      req.params.schoolId,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const { from, to } = req.query;

    if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
      return res.status(400).json({
        success: false,
        message: "Dates must use YYYY-MM-DD format",
      });
    }

    const fees = school.feeCollections
      .filter((fee) => {
        const date = new Date(fee.collectedDate)
          .toISOString()
          .substring(0, 10);

        return (!from || date >= from) && (!to || date <= to);
      })
      .map((fee) => {
        const classDetails = school.classes.id(fee.classId);

        return {
          ...fee.toObject(),
          className: classDetails?.className || "",
          coursefee: classDetails?.coursefee ?? 0,
        };
      })
      .sort(
        (a, b) =>
          new Date(b.collectedDate) - new Date(a.collectedDate)
      );

    const total = fees.reduce(
      (sum, fee) => sum + fee.amount,
      0
    );

    return res.status(200).json({
      success: true,
      count: fees.length,
      totalFeesCollected: total,
      fees,
    });
  } catch (error) {
    console.error("Get school fees error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// UPDATE FEE COLLECTION
export const updateSchoolFee = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.schoolId,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    if (!isValidId(req.params.feeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid fee ID",
      });
    }

    const fee = school.feeCollections.id(req.params.feeId);

    if (!fee) {
      return res.status(404).json({
        success: false,
        message: "Fee collection not found",
      });
    }

    const {
      amount,
      collectedDate,
      classId,
      paymentMethod,
      transactionReference,
      receiptNumber,
      remarks,
    } = req.body;

    if (amount !== undefined) {
      if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid fee amount",
        });
      }
      fee.amount = Number(amount);
    }

    if (collectedDate !== undefined) {
      if (Number.isNaN(Date.parse(collectedDate))) {
        return res.status(400).json({
          success: false,
          message: "Invalid collection date",
        });
      }
      fee.collectedDate = collectedDate;
    }

    if (classId !== undefined) {
      if (classId && !getClass(school, classId)) {
        return res.status(404).json({
          success: false,
          message: "Class not found in this school",
        });
      }
      fee.classId = classId || null;
    }

    if (paymentMethod !== undefined) {
      if (!allowedPaymentMethods.includes(paymentMethod)) {
        return res.status(400).json({
          success: false,
          message: "Invalid payment method",
        });
      }
      fee.paymentMethod = paymentMethod;
    }

    if (transactionReference !== undefined) {
      fee.transactionReference = transactionReference;
    }

    if (receiptNumber !== undefined) {
      fee.receiptNumber = receiptNumber;
    }

    if (remarks !== undefined) {
      fee.remarks = remarks;
    }

    await school.save();

    return res.status(200).json({
      success: true,
      message: "Fee collection updated successfully",
      fee,
    });
  } catch (error) {
    console.error("Update school fee error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// DELETE FEE COLLECTION
export const deleteSchoolFee = async (req, res) => {
  try {
    const school = await getSchool(
      req.params.schoolId,
      getCompanyId(req)
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const fee = school.feeCollections.id(req.params.feeId);

    if (!fee) {
      return res.status(404).json({
        success: false,
        message: "Fee collection not found",
      });
    }

    fee.deleteOne();
    await school.save();

    return res.status(200).json({
      success: true,
      message: "Fee collection deleted successfully",
    });
  } catch (error) {
    console.error("Delete school fee error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// DAILY TOPIC MANAGEMENT
// =====================================================

// ADD DAILY TOPIC
export const createDailyTopic = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      schoolId,
      classId,
      instructorId,
      date,
      topicsCovered,
      completionStatus,
      remarks,
    } = req.body;

    if (!schoolId || !classId || !date) {
      return res.status(400).json({
        success: false,
        message: "School, class and date are required",
      });
    }

    if (!instructorId || !isValidId(instructorId)) {
      return res.status(400).json({
        success: false,
        message: "An employee who covered the topic is required",
      });
    }

    const instructor = await Employee.findOne({
      _id: instructorId,
      companyId,
      isDeleted: false,
    });

    if (!instructor) {
      return res.status(404).json({
        success: false,
        message: "Employee not found in this company",
      });
    }

    if (!isValidDate(date)) {
      return res.status(400).json({
        success: false,
        message: "Date must use YYYY-MM-DD format",
      });
    }

    if (
      !Array.isArray(topicsCovered) ||
      topicsCovered.some(
        (topic) => typeof topic !== "string" || !topic.trim()
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Topics covered must be an array of non-empty strings",
      });
    }

    const status = completionStatus || "COMPLETED";

    if (!allowedCompletionStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid completion status",
      });
    }

    const school = await getSchool(schoolId, companyId);

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    const schoolClass = getClass(school, classId);

    if (!schoolClass) {
      return res.status(404).json({
        success: false,
        message: "Class not found in this school",
      });
    }

    const dailyTopic = await DailyTopic.create({
      companyId,
      schoolId,
      classId,
      instructorId,
      date,
      topicsCovered: topicsCovered.map((topic) => topic.trim()),
      completionStatus: status,
      remarks,
    });

    // Also save the school visit of the employee for this day.
    try {
      await recordVisitFromDailyTopic({
        companyId,
        employeeId: instructorId,
        schoolId,
        classId,
        date,
        createdBy: req.user._id,
      });
    } catch (visitError) {
      console.error("Record school visit error:", visitError);
    }

    return res.status(201).json({
      success: true,
      message: "Daily topic report created successfully",
      dailyTopic,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A daily report already exists for this class and date",
      });
    }

    console.error("Create daily topic error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// GET DAILY TOPICS
export const getDailyTopics = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { schoolId, classId, from, to, instructorId } = req.query;

    const filter = { companyId };

    if (instructorId) {
      if (!isValidId(instructorId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid employee ID",
        });
      }

      filter.instructorId = instructorId;
    }

    if (schoolId) {
      if (!isValidId(schoolId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid school ID",
        });
      }

      const school = await getSchool(schoolId, companyId);

      if (!school) {
        return res.status(404).json({
          success: false,
          message: "School not found",
        });
      }

      filter.schoolId = schoolId;
    }

    if (classId) {
      if (!isValidId(classId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid class ID",
        });
      }

      filter.classId = classId;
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

    const dailyTopics = await DailyTopic.find(filter).sort({
      date: -1,
      createdAt: -1,
    });

    // Add the employee name, so the client can show who covered the topics
    const employeeIds = [
      ...new Set(
        dailyTopics
          .map((item) => item.instructorId?.toString())
          .filter(Boolean)
      ),
    ];

    const employees = await Employee.find({
      _id: { $in: employeeIds },
      companyId,
    })
      .select("name employeeCode")
      .lean();

    const employeeMap = new Map(
      employees.map((employee) => [
        employee._id.toString(),
        employee,
      ])
    );

    const result = dailyTopics.map((item) => {
      const data = item.toObject();
      const employee = employeeMap.get(
        data.instructorId?.toString()
      );

      data.instructorName = employee?.name || "";
      data.instructorCode = employee?.employeeCode || "";

      return data;
    });

    return res.status(200).json({
      success: true,
      count: result.length,
      dailyTopics: result,
    });
  } catch (error) {
    console.error("Get daily topics error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// UPDATE DAILY TOPIC
export const updateDailyTopic = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid daily topic ID",
      });
    }

    const dailyTopic = await DailyTopic.findOne({
      _id: id,
      companyId: getCompanyId(req),
    });

    if (!dailyTopic) {
      return res.status(404).json({
        success: false,
        message: "Daily topic report not found",
      });
    }

    const {
      date,
      topicsCovered,
      completionStatus,
      instructorId,
      remarks,
    } = req.body;

    if (date !== undefined) {
      if (!isValidDate(date)) {
        return res.status(400).json({
          success: false,
          message: "Date must use YYYY-MM-DD format",
        });
      }
      dailyTopic.date = date;
    }

    if (topicsCovered !== undefined) {
      if (
        !Array.isArray(topicsCovered) ||
        topicsCovered.some(
          (topic) => typeof topic !== "string" || !topic.trim()
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid topics covered",
        });
      }

      dailyTopic.topicsCovered = topicsCovered.map((topic) =>
        topic.trim()
      );
    }

    if (completionStatus !== undefined) {
      if (!allowedCompletionStatuses.includes(completionStatus)) {
        return res.status(400).json({
          success: false,
          message: "Invalid completion status",
        });
      }

      dailyTopic.completionStatus = completionStatus;
    }

    if (instructorId !== undefined) {
      if (!instructorId || !isValidId(instructorId)) {
        return res.status(400).json({
          success: false,
          message: "A valid employee is required",
        });
      }

      const instructor = await Employee.findOne({
        _id: instructorId,
        companyId: getCompanyId(req),
        isDeleted: false,
      });

      if (!instructor) {
        return res.status(404).json({
          success: false,
          message: "Employee not found in this company",
        });
      }

      dailyTopic.instructorId = instructorId;
    }

    if (remarks !== undefined) {
      dailyTopic.remarks = remarks;
    }

    await dailyTopic.save();

    return res.status(200).json({
      success: true,
      message: "Daily topic report updated successfully",
      dailyTopic,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A report already exists for this class and date",
      });
    }

    console.error("Update daily topic error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// DELETE DAILY TOPIC
export const deleteDailyTopic = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid daily topic ID",
      });
    }

    const dailyTopic = await DailyTopic.findOneAndDelete({
      _id: id,
      companyId: getCompanyId(req),
    });

    if (!dailyTopic) {
      return res.status(404).json({
        success: false,
        message: "Daily topic report not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Daily topic report deleted successfully",
    });
  } catch (error) {
    console.error("Delete daily topic error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};





export const getSchoolAndClass = async (req, res) => {
  const { schoolId, classId } = req.params;

  if (
    !mongoose.Types.ObjectId.isValid(schoolId) ||
    !mongoose.Types.ObjectId.isValid(classId)
  ) {
    return { error: "Invalid school or class ID", status: 400 };
  }

  const school = await School.findOne({
    _id: schoolId,
    companyId: req.user.companyId,
    isDeleted: false,
  });

  if (!school) {
    return { error: "School not found", status: 404 };
  }

  const classItem = school.classes.id(classId);

  if (!classItem) {
    return { error: "Class not found", status: 404 };
  }

  return { school, classItem };
};

export const calculateInstallmentStatus = (installment) => {
  const paid = Number(installment.paidAmount || 0);
  const amount = Number(installment.amount || 0);
  const remaining = amount - paid;

  if (remaining <= 0) return "PAID";

  if (paid > 0) return "PARTIAL";

  if (new Date(installment.dueDate) < new Date()) {
    return "OVERDUE";
  }

  return "PENDING";
};

// ==========================================
// 1. CREATE CLASS FEE
// ==========================================





export const createClassFee = async (req, res) => {
  try {
    const { schoolId, classId } = req.params;
    const { installments } = req.body;

    const companyId = req.user.companyId;

    // Validate IDs
    if (
      !mongoose.isValidObjectId(schoolId) ||
      !mongoose.isValidObjectId(classId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid school ID or class ID",
      });
    }

    // Validate installments
    if (!Array.isArray(installments) || installments.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least one installment",
      });
    }

    // Find school belonging to logged-in company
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

    // Find class
    const classData = school.classes.id(classId);

    if (!classData) {
      return res.status(404).json({
        success: false,
        message: "Class not found",
      });
    }

    // Validate course fee
    const courseFee = Number(classData.coursefee);

    if (!Number.isFinite(courseFee) || courseFee <= 0) {
      return res.status(400).json({
        success: false,
        message: "Please set a valid course fee for this class",
      });
    }

    // Check course ID
    if (!classData.courseId) {
      return res.status(400).json({
        success: false,
        message: "Course is not assigned to this class",
      });
    }

    // Validate installment data
    const installmentNumbers = new Set();

    let newInstallmentTotal = 0;

    for (const item of installments) {
      const {
        installmentNumber,
        amount,
        dueDate,
        courseId,
      } = item;

      if (
        !Number.isInteger(Number(installmentNumber)) ||
        Number(installmentNumber) < 1
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid installment number",
        });
      }

      if (
        amount === undefined ||
        amount === null ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Installment amount must be greater than zero",
        });
      }

      if (!dueDate || isNaN(new Date(dueDate).getTime())) {
        return res.status(400).json({
          success: false,
          message: "Valid due date is required",
        });
      }

      if (
        courseId &&
        !mongoose.isValidObjectId(courseId)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid course ID",
        });
      }

      const number = Number(installmentNumber);

      if (installmentNumbers.has(number)) {
        return res.status(400).json({
          success: false,
          message: `Duplicate installment number: ${number}`,
        });
      }

      installmentNumbers.add(number);

      // Prevent duplicate installment numbers in existing records
      const alreadyExists = classData.installments.some(
        (existing) =>
          existing.installmentNumber === number
      );

      if (alreadyExists) {
        return res.status(400).json({
          success: false,
          message: `Installment ${number} already exists`,
        });
      }

      newInstallmentTotal += Number(amount);
    }

    // Calculate existing installment total
    const existingInstallmentTotal = classData.installments.reduce(
      (sum, item) => sum + Number(item.amount || 0),
      0
    );

    const updatedInstallmentTotal =
      existingInstallmentTotal + newInstallmentTotal;

    // Ensure total installments do not exceed course fee
    if (updatedInstallmentTotal > courseFee) {
      return res.status(400).json({
        success: false,
        message: "Total installment amount cannot exceed the course fee",
        data: {
          courseFee,
          existingInstallmentTotal,
          newInstallmentTotal,
          remainingAmount: Math.max(
            0,
            courseFee - existingInstallmentTotal
          ),
          attemptedTotal: updatedInstallmentTotal,
        },
      });
    }

    // Add installments
    const newInstallments = installments.map((item) => ({
      courseId: item.courseId || classData.courseId,

      installmentNumber: Number(item.installmentNumber),

      amount: Number(item.amount),

      dueDate: new Date(item.dueDate),

      paidAmount: 0,

      status: "PAID",

      paidDate: null,

      paymentMethod: null,

      transactionId: item.transactionId || "",

      notes: item.notes || "",
    }));

    classData.installments.push(...newInstallments);

    await school.save();

    // Calculate totals
    const totalInstallmentAmount = classData.installments.reduce(
      (sum, item) => sum + Number(item.amount || 0),
      0
    );

    const totalPaid = classData.installments.reduce(
      (sum, item) => sum + Number(item.paidAmount || 0),
      0
    );

    const totalBalance = totalInstallmentAmount - totalPaid;

    return res.status(201).json({
      success: true,
      message: "Class installments created successfully",

      schoolName: school.schoolName,

      className: classData.className,

      section: classData.section,

      coursefee: courseFee,

      installments: classData.installments,

      totalInstallmentAmount,

      totalPaid,

      totalBalance,

      remainingCourseFee: courseFee - totalInstallmentAmount,
    });

  } catch (error) {
    console.error("Create Class Fee Error:", error);

    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to create class installments",
      error: error.message,
    });
  }
};



// ==========================================
// 2. GET CLASS FEE
// ==========================================

export const getClassFees = async (req, res) => {
  try {
    const { schoolId, classId } = req.params;

    if (
      !mongoose.Types.ObjectId.isValid(schoolId) ||
      !mongoose.Types.ObjectId.isValid(classId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid school ID or class ID",
      });
    }

    const classItem = await School.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(schoolId),
          isDeleted: false,
        },
      },
      { $unwind: "$classes" },
      {
        $match: {
          "classes._id": new mongoose.Types.ObjectId(classId),
        },
      },
    ]);

    if (!classItem.length) {
      return res.status(404).json({
        success: false,
        message: "Class not found",
      });
    }

    const school = classItem[0];
    const classData = school.classes;

    const classInstallments = (classData.installments || []).map((item) => ({
      ...item,
    }));

    const studentIds = (classData.students || []).map(
      (entry) => entry.studentId
    );
    const effectiveCourseId = String(classData.courseId || classData._id);

    const classStudents = studentIds.length
      ? await Student.find({
          _id: { $in: studentIds },
          companyId: school.companyId,
          isDeleted: false,
        })
          .select("name studentCode courseFee installments")
          .lean()
      : [];

    const studentCourseFees = classStudents.reduce(
      (sum, stu) => sum + Number(stu.courseFee || 0),
      0
    );

    const studentInstallments = classStudents.flatMap((stu) =>
      (stu.installments || [])
        .filter((inst) => String(inst.courseId) === effectiveCourseId)
        .map((inst) => ({
          ...inst,
          studentId: stu._id,
          studentName: stu.name,
          studentCode: stu.studentCode,
        }))
    );

    const installments = [...classInstallments, ...studentInstallments].sort(
      (a, b) =>
        new Date(b.paidDate || b.dueDate || 0).getTime() -
        new Date(a.paidDate || a.dueDate || 0).getTime()
    );

    const coursefee =
      studentCourseFees > 0 ? studentCourseFees : Number(classData.coursefee || 0);

    const totalInstallmentAmount = installments.reduce(
      (sum, item) => sum + Number(item.amount || 0),
      0
    );

    const totalPaid = installments.reduce(
      (sum, item) => sum + Number(item.paidAmount || 0),
      0
    );

    const totalBalance = Math.max(0, coursefee - totalPaid);

    return res.status(200).json({
      success: true,
      data: {
        schoolId: school._id,
        schoolName: school.schoolName,
        classId: classData._id,
        className: classData.className,
        section: classData.section,
        coursefee,
        installments,
        totalInstallmentAmount,
        totalPaid,
        totalBalance,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// SCHOOL CLASS STUDENT CRUD (ADD, LIST, EDIT, DELETE)
// =====================================================

export const getClassStudents = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { schoolId, classId } = req.params;

    const school = await getSchool(schoolId, companyId);
    if (!school) {
      return res.status(404).json({ success: false, message: "School not found" });
    }

    const classData = getClass(school, classId);
    if (!classData) {
      return res.status(404).json({ success: false, message: "Class not found" });
    }

    const studentIds = (classData.students || []).map((entry) => entry.studentId);
    const students = await Student.find({
      _id: { $in: studentIds },
      companyId,
      isDeleted: false,
    }).sort({ name: 1 });

    return res.status(200).json({
      success: true,
      schoolId: school._id,
      classId: classData._id,
      className: classData.className,
      courseId: classData.courseId || null,
      students,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const addOrCreateClassStudent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const userId = req.user?._id;
    const { schoolId, classId } = req.params;

    if (!companyId || !userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication information missing",
      });
    }

    const school = await getSchool(schoolId, companyId);
    if (!school) {
      return res.status(404).json({ success: false, message: "School not found" });
    }

    const classData = getClass(school, classId);
    if (!classData) {
      return res.status(404).json({ success: false, message: "Class not found" });
    }

    const { studentId } = req.body;

    // Mode 1: Enroll an existing student into this school class
    if (studentId) {
      if (!isValidId(studentId)) {
        return res.status(400).json({ success: false, message: "Invalid student id" });
      }

      const existingStudent = await Student.findOne({
        _id: studentId,
        companyId,
        isDeleted: false,
      });

      if (!existingStudent) {
        return res.status(404).json({ success: false, message: "Student not found" });
      }

      const alreadyInClass = classData.students.some(
        (entry) => String(entry.studentId) === String(existingStudent._id)
      );

      if (!alreadyInClass) {
        classData.students.push({ studentId: existingStudent._id });
        classData.studentCount = classData.students.length;
        await school.save();
      }

      if (!existingStudent.schoolId) {
        existingStudent.schoolId = school._id;
        existingStudent.classId = classData._id;
        existingStudent.schoolName = existingStudent.schoolName || school.schoolName;
        existingStudent.studentType = "SCHOOL";
        await existingStudent.save();
      }

      if (classData.courseId) {
        await Course.updateOne(
          { _id: classData.courseId, companyId },
          { $addToSet: { students: existingStudent._id } }
        );
      }

      return res.status(200).json({
        success: true,
        message: alreadyInClass
          ? "Student is already enrolled in this class"
          : "Student added to class successfully",
        student: existingStudent,
      });
    }

    // Mode 2: Create a new school student and enroll into this class (and linked course)
    const {
      studentCode: rawStudentCode,
      name,
      email,
      phone,
      guardianName,
      guardianPhone,
      courseName,
      courseFee,
      admissionDate,
      status,
      address,
    } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Student name is required",
      });
    }

    const studentCode =
      rawStudentCode?.trim() || (await generateNextStudentCode(companyId));

    let resolvedCourseName = courseName?.trim() || "";
    let resolvedCourseFee = Number(courseFee || 0);
    if (classData.courseId) {
      const linkedCourse = await Course.findOne({
        _id: classData.courseId,
        companyId,
      })
        .select("title price")
        .lean();
      if (!resolvedCourseName && linkedCourse?.title) {
        resolvedCourseName = linkedCourse.title;
      }
      if (!courseFee && linkedCourse?.price) {
        resolvedCourseFee = Number(linkedCourse.price);
      }
    }

    const student = await Student.create({
      companyId,
      studentCode,
      name: name.trim(),
      email,
      phone,
      guardianName,
      guardianPhone,
      schoolName: school.schoolName,
      studentType: "SCHOOL",
      schoolId: school._id,
      classId: classData._id,
      courseName: resolvedCourseName,
      courseFee: Number.isFinite(resolvedCourseFee) && resolvedCourseFee >= 0 ? resolvedCourseFee : 0,
      admissionDate,
      status,
      address,
      createdBy: userId,
    });

    classData.students.push({ studentId: student._id });
    classData.studentCount = classData.students.length;
    await school.save();

    if (classData.courseId) {
      await Course.updateOne(
        { _id: classData.courseId, companyId },
        { $addToSet: { students: student._id } }
      );
    }

    return res.status(201).json({
      success: true,
      message: "Student created and added to class successfully",
      student,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message:
        error.code === 11000
          ? "Student code already exists. Please try again."
          : error.message,
    });
  }
};

export const updateClassStudent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { schoolId, classId, studentId } = req.params;

    if (!isValidId(studentId)) {
      return res.status(400).json({ success: false, message: "Invalid student id" });
    }

    const school = await getSchool(schoolId, companyId);
    if (!school) {
      return res.status(404).json({ success: false, message: "School not found" });
    }

    const classData = getClass(school, classId);
    if (!classData) {
      return res.status(404).json({ success: false, message: "Class not found" });
    }

    const inClass = classData.students.some(
      (entry) => String(entry.studentId) === String(studentId)
    );
    if (!inClass) {
      return res.status(404).json({
        success: false,
        message: "Student is not enrolled in this class",
      });
    }

    const {
      studentCode,
      name,
      email,
      phone,
      guardianName,
      guardianPhone,
      schoolName,
      courseName,
      courseFee,
      admissionDate,
      status,
      address,
    } = req.body;

    const updates = {
      updatedBy: req.user?._id,
    };

    if (name !== undefined) updates.name = name;
    if (email !== undefined) updates.email = email;
    if (phone !== undefined) updates.phone = phone;
    if (guardianName !== undefined) updates.guardianName = guardianName;
    if (guardianPhone !== undefined) updates.guardianPhone = guardianPhone;
    if (schoolName !== undefined) updates.schoolName = schoolName;
    if (courseName !== undefined) updates.courseName = courseName;
    if (courseFee !== undefined) {
      const feeNum = Number(courseFee);
      if (Number.isFinite(feeNum) && feeNum >= 0) updates.courseFee = feeNum;
    }
    if (admissionDate !== undefined) updates.admissionDate = admissionDate;
    if (status !== undefined) updates.status = status;
    if (address !== undefined) updates.address = address;

    if (studentCode !== undefined && String(studentCode).trim()) {
      updates.studentCode = String(studentCode).trim();
    }

    const student = await Student.findOneAndUpdate(
      { _id: studentId, companyId, isDeleted: false },
      updates,
      { new: true }
    );

    if (!student) {
      return res.status(404).json({ success: false, message: "Student not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Student updated successfully",
      student,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message:
        error.code === 11000
          ? "Student code already exists."
          : error.message,
    });
  }
};

export const removeOrDeleteClassStudent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { schoolId, classId, studentId } = req.params;
    const shouldDeleteStudent =
      req.query.deleteStudent === "true" || req.body?.deleteStudent === true;

    if (!isValidId(studentId)) {
      return res.status(400).json({ success: false, message: "Invalid student id" });
    }

    const school = await getSchool(schoolId, companyId);
    if (!school) {
      return res.status(404).json({ success: false, message: "School not found" });
    }

    const classData = getClass(school, classId);
    if (!classData) {
      return res.status(404).json({ success: false, message: "Class not found" });
    }

    const inClass = classData.students.some(
      (entry) => String(entry.studentId) === String(studentId)
    );
    if (!inClass) {
      return res.status(400).json({
        success: false,
        message: "Student is not enrolled in this class",
      });
    }

    classData.students = classData.students.filter(
      (entry) => String(entry.studentId) !== String(studentId)
    );
    classData.studentCount = classData.students.length;
    await school.save();

    if (shouldDeleteStudent) {
      await Student.findOneAndUpdate(
        { _id: studentId, companyId, isDeleted: false },
        { isDeleted: true, updatedBy: req.user?._id }
      );
      await Course.updateMany(
        { companyId, students: studentId },
        { $pull: { students: studentId } }
      );
      await School.updateMany(
        { companyId, "classes.students.studentId": studentId },
        { $pull: { "classes.$[].students": { studentId } } }
      );

      return res.status(200).json({
        success: true,
        message: "Student deleted successfully",
      });
    }

    if (classData.courseId) {
      await Course.updateOne(
        { _id: classData.courseId, companyId },
        { $pull: { students: studentId } }
      );
    }

    return res.status(200).json({
      success: true,
      message: "Student removed from class successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};








