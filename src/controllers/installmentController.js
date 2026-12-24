




import mongoose from "mongoose";
import Student from "../models/Student.js";
import Course from "../models/Course.js";
const getCompanyId = (req) => {
  return req.companyId || req.company?._id;
};

// ------------------------------------
// Add installment to student
// ------------------------------------
export const addInstallment = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      studentId,
      courseId,
    } = req.params;

    const {
      installmentNumber,
      amount,
      dueDate,
      paymentDate,
      paymentMethod,
      transactionId,
      notes,
    } = req.body;

    console.log("studentId:", studentId);
    console.log("courseId:", courseId);
    console.log("body:", req.body);


    const course = mongoose.Types.ObjectId.isValid(courseId)
      ? await Course.findById(courseId)
      : null;

    if (
      !courseId ||
      !installmentNumber ||
      !amount ||
      !dueDate
    ) {
      return res.status(400).json({
        message:
          "courseId, installmentNumber, amount and dueDate are required",
      });
    }

    const student = await Student.findOne({
      _id: studentId,
      companyId,
      isDeleted: false,
    });

    if (!student) {
      return res.status(404).json({
        message: "Student not found",
      });
    }

    const coursefee =
      Number(student.courseFee) > 0
        ? Number(student.courseFee)
        : Number(course?.price || 0);

    if (coursefee > 0 && Number(amount) > coursefee) {
      return res.status(400).json({
        message: "Entered amount should not exceed Course Fee",
      });
    }

    student.installments.push({
      courseId,
      installmentNumber,
      amount: Number(amount),
      dueDate,
      paidAmount: Number(amount),
      paidDate: paymentDate || dueDate || new Date(),
      paymentMethod: paymentMethod || "CASH",
      transactionId: transactionId || "",
      status: "PAID",
      notes: notes || "",
    });

    await student.save();

    const newInstallment =
      student.installments[
        student.installments.length - 1
      ];

    return res.status(201).json({
      message: "Installment added successfully",
      installment: newInstallment,
    });
  } catch (error) {
    console.error("Error adding installment:", error);

    return res.status(500).json({
      message: "Error adding installment",
      error: error.message,
    });
  }
};



export const getStudentInstallments = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      studentId,
      courseId,
    } = req.params;

    console.log("studentId:", studentId);
    console.log("courseId:", courseId);
    console.log("companyId:", companyId);

    const student = await Student.findOne({
      _id: studentId,
      companyId,
      isDeleted: false,
    }).select("installments courseFee");

    if (!student) {
      return res.status(404).json({
        message: "Student not found",
      });
    }

    // --------------------------------
    // 1. Get installments
    // --------------------------------

    let installments = student.installments || [];


    console.log("installments",installments)

    // Filter by course
    if (courseId) {
      installments = installments.filter(
        (item) =>
          String(item.courseId) === String(courseId)
      );
    }

    // Sort by installment number
    installments.sort(
      (a, b) =>
        a.installmentNumber -
        b.installmentNumber
    );

    // --------------------------------
    // 2. Calculate payment summary
    // --------------------------------

const course = mongoose.Types.ObjectId.isValid(courseId)
  ? await Course.findById(courseId)
  : null;
const courseFee =
  Number(student.courseFee) > 0
    ? Number(student.courseFee)
    : Number(course?.price || 0);
const totalPaid = installments.reduce(
  (total, item) => {
    console.log("itemssssss", item,total);

    return total + Number(item.paidAmount || 0);
  },
  0
);

    const pendingAmount = Math.max(
      courseFee - totalPaid,
      0
    );

    // --------------------------------
    // 3. Calculate installment counts
    // --------------------------------

    const totalInstallments =
      installments.length;

    const paidInstallments =
      installments.filter(
        (item) => item.status === "PAID"
      ).length;

    const partialInstallments =
      installments.filter(
        (item) => item.status === "PARTIAL"
      ).length;

    const pendingInstallments =
      installments.filter(
        (item) =>
          item.status === "PENDING"
      ).length;

    const overdueInstallments =
      installments.filter(
        (item) =>
          item.status === "OVERDUE"
      ).length;

    // --------------------------------
    // 4. Payment history
    // --------------------------------

    const paymentHistory =
      installments
        .filter(
          (item) =>
            Number(item.paidAmount || 0) > 0
        )
        .map((item) => ({
          _id: item._id,
          installmentNumber:
            item.installmentNumber,
          amount: item.amount,
          paidAmount: item.paidAmount,
          paidDate: item.paidDate,
          paymentMethod:
            item.paymentMethod,
          transactionId:
            item.transactionId,
          notes: item.notes,
          status: item.status,
        }));

    // --------------------------------
    // 5. Remaining amount per installment
    // --------------------------------

    const installmentHistory =
      installments.map((item) => ({
        _id: item._id,
        courseId: item.courseId,
        installmentNumber:
          item.installmentNumber,

        amount: item.amount,

        paidAmount:
          item.paidAmount || 0,

        pendingAmount: Math.max(
          Number(item.amount || 0) -
            Number(item.paidAmount || 0),
          0
        ),

        dueDate: item.dueDate,

        paidDate: item.paidDate,

        paymentMethod:
          item.paymentMethod,

        transactionId:
          item.transactionId,

        notes: item.notes,

        status: item.status,
      }));

    // --------------------------------
    // 6. Final response
    // --------------------------------

    return res.status(200).json({
      message:
        "Student installments fetched successfully",

      summary: {
        courseFee,
        totalPaid,
        pendingAmount,

        totalInstallments,
        paidInstallments,
        partialInstallments,
        pendingInstallments,
        overdueInstallments,

        paymentProgress:
          courseFee > 0
            ? Math.round(
                (totalPaid / courseFee) *
                  100
              )
            : 0,
      },

      installments:
        installmentHistory,

      paymentHistory,
    });
  } catch (error) {
    console.error(
      "Error fetching installments:",
      error
    );

    return res.status(500).json({
      message:
        "Error fetching installments",
      error: error.message,
    });
  }
};



export const updateInstallment = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const { studentId, installmentId } =
      req.params;

    const {
      paidAmount,
      paidDate,
      paymentMethod,
      transactionId,
      notes,
    } = req.body;

    const student = await Student.findOne({
      _id: studentId,
      companyId,
      isDeleted: false,
    });

    if (!student) {
      return res.status(404).json({
        message: "Student not found",
      });
    }

    const installment =
      student.installments.id(installmentId);

    if (!installment) {
      return res.status(404).json({
        message: "Installment not found",
      });
    }

    if (paidAmount !== undefined) {
      const amount = Number(paidAmount);

      if (amount < 0) {
        return res.status(400).json({
          message: "Paid amount cannot be negative",
        });
      }

      if (amount > installment.amount) {
        return res.status(400).json({
          message:
            "Paid amount cannot be greater than installment amount",
        });
      }

      installment.paidAmount = amount;

      if (amount === 0) {
        installment.status = "PENDING";
      } else if (amount < installment.amount) {
        installment.status = "PARTIAL";
      } else {
        installment.status = "PAID";
      }

      if (amount === installment.amount) {
        installment.paidDate =
          paidDate || new Date();
      } else {
        installment.paidDate = null;
      }
    }

    if (paymentMethod !== undefined) {
      installment.paymentMethod =
        paymentMethod;
    }

    if (transactionId !== undefined) {
      installment.transactionId =
        transactionId;
    }

    if (notes !== undefined) {
      installment.notes = notes;
    }

    await student.save();

    return res.status(200).json({
      message: "Installment updated successfully",
      installment,
    });
  } catch (error) {
    console.error(
      "Error updating installment:",
      error
    );

    return res.status(500).json({
      message: "Error updating installment",
      error: error.message,
    });
  }
};


export const deleteInstallment = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { studentId, installmentId } =
      req.params;

    const student = await Student.findOne({
      _id: studentId,
      companyId,
      isDeleted: false,
    });

    if (!student) {
      return res.status(404).json({
        message: "Student not found",
      });
    }

    const installment =
      student.installments.id(installmentId);

    if (!installment) {
      return res.status(404).json({
        message: "Installment not found",
      });
    }

    installment.deleteOne();

    await student.save();

    return res.status(200).json({
      message: "Installment deleted successfully",
    });
  } catch (error) {
    console.error(
      "Error deleting installment:",
      error
    );

    return res.status(500).json({
      message: "Error deleting installment",
      error: error.message,
    });
  }
};