import Course from "../models/Course.js";
import Student from "../models/Student.js";
import { generateNextStudentCode } from "./studentController.js";
import mongoose from "mongoose";


const getCompanyId = (req) => {
  return req.companyId || req.company?._id;
};

const getAllCourses = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const courses = await Course.find({ companyId });
    res.status(200).json(courses);
  }
    catch (error) {
    res.status(500).json({ message: "Error fetching courses", error: error.message });
    }
};



const getCourseById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    const course = await Course.findOne({ _id: id, companyId });
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }
    res.status(200).json(course);
  } catch (error) {
    res.status(500).json({ message: "Error fetching course", error: error.message });
  }
};



const createCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const course = new Course({ ...req.body, companyId });
    await course.save();
    res.status(201).json(course);
  } catch (error) {
    res.status(500).json({ message: "Error creating course", error: error.message });
  }
};



const updateCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    const course = await Course.findOne({ _id: id,companyId });
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }
    Object.assign(course, req.body);
    await course.save();
    res.status(200).json(course);
  } catch (error) {
    res.status(500).json({ message: "Error updating course", error: error.message });
  }
};


const deleteCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    const course = await Course.findOneAndDelete({ _id: id, companyId });
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }
    res.status(200).json({ message: "Course deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Error deleting course", error: error.message });
  }
};








const addStudentToCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { studentId, courseIds } = req.body;
    if (!studentId || !Array.isArray(courseIds) || courseIds.length === 0) {
      return res.status(400).json({
        message: "studentId and courseIds are required",
      });
    }

    const courses = await Course.find({
      _id: { $in: courseIds },
      companyId,
    });

    if (courses.length === 0) {
      return res.status(404).json({
        message: "No valid courses found",
      });
    }
    const alreadyAssigned = [];
    const coursesToAssign = [];

    for (const course of courses) {
      const exists = course.students.some(
        (id) => id.toString() === studentId.toString()
      );

      if (exists) {
        alreadyAssigned.push(course.title);
      } else {
        coursesToAssign.push(course);
      }
    }

    for (const course of coursesToAssign) {
      course.students.push(studentId);
      await course.save();
    }

    return res.status(200).json({
      message: "Courses processed successfully",
      assignedCourses: coursesToAssign.map((course) => ({
        _id: course._id,
        title: course.title,
      })),
      alreadyAssigned,
    });
  } catch (error) {
    console.error("Error assigning courses:", error);

    return res.status(500).json({
      message: "Error assigning courses",
      error: error.message,
    });
  }
};

/* =========================================================
   CLASS / COURSE STUDENT MANAGEMENT (ADD, LIST, EDIT, DELETE)
========================================================= */

const getCourseStudents = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { courseId } = req.params;

    if (!mongoose.isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course id" });
    }

    const course = await Course.findOne({ _id: courseId, companyId }).lean();
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }

    const students = await Student.find({
      _id: { $in: course.students || [] },
      companyId,
      isDeleted: false,
    }).sort({ name: 1 });

    return res.status(200).json({
      success: true,
      students,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error fetching course students",
      error: error.message,
    });
  }
};

const addOrCreateStudentInCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const userId = req.user?._id;
    const { courseId } = req.params;

    if (!companyId || !userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication information missing",
      });
    }

    if (!mongoose.isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course id" });
    }

    const course = await Course.findOne({ _id: courseId, companyId });
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }

    const { studentId } = req.body;

    // Mode 1: Enroll an existing student into this course
    if (studentId) {
      const existingStudent = await Student.findOne({
        _id: studentId,
        companyId,
        isDeleted: false,
      });

      if (!existingStudent) {
        return res.status(404).json({ message: "Student not found" });
      }

      const alreadyEnrolled = course.students.some(
        (id) => String(id) === String(existingStudent._id)
      );

      if (!alreadyEnrolled) {
        course.students.push(existingStudent._id);
        await course.save();
      }

      return res.status(200).json({
        success: true,
        message: alreadyEnrolled
          ? "Student is already enrolled in this course"
          : "Student added to course successfully",
        student: existingStudent,
      });
    }

    // Mode 2: Create a new student and enroll directly into this course
    const {
      studentCode: rawStudentCode,
      name,
      email,
      phone,
      guardianName,
      guardianPhone,
      schoolName,
      courseName,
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

    const student = await Student.create({
      companyId,
      studentCode,
      name: name.trim(),
      email,
      phone,
      guardianName,
      guardianPhone,
      schoolName,
      courseName: courseName?.trim() || course.title,
      admissionDate,
      status,
      address,
      createdBy: userId,
    });

    course.students.push(student._id);
    await course.save();

    return res.status(201).json({
      success: true,
      message: "Student created and added to course successfully",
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

const updateStudentInCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { courseId, studentId } = req.params;

    if (
      !mongoose.isValidObjectId(courseId) ||
      !mongoose.isValidObjectId(studentId)
    ) {
      return res.status(400).json({ message: "Invalid course or student id" });
    }

    const course = await Course.findOne({ _id: courseId, companyId }).lean();
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }

    const isEnrolled = (course.students || []).some(
      (id) => String(id) === String(studentId)
    );
    if (!isEnrolled) {
      return res
        .status(404)
        .json({ message: "Student is not enrolled in this course" });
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
      admissionDate,
      status,
      address,
    } = req.body;

    const updates = {
      name,
      email,
      phone,
      guardianName,
      guardianPhone,
      schoolName,
      courseName,
      admissionDate,
      status,
      address,
      updatedBy: req.user?._id,
    };

    if (studentCode !== undefined && String(studentCode).trim()) {
      updates.studentCode = String(studentCode).trim();
    }

    const student = await Student.findOneAndUpdate(
      { _id: studentId, companyId, isDeleted: false },
      updates,
      { new: true }
    );

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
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

const removeOrDeleteStudentInCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { courseId, studentId } = req.params;
    const shouldDeleteStudent =
      req.query.deleteStudent === "true" || req.body?.deleteStudent === true;

    if (
      !mongoose.isValidObjectId(courseId) ||
      !mongoose.isValidObjectId(studentId)
    ) {
      return res.status(400).json({ message: "Invalid course or student id" });
    }

    const course = await Course.findOne({ _id: courseId, companyId });
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }

    const isEnrolled = course.students.some(
      (id) => String(id) === String(studentId)
    );
    if (!isEnrolled) {
      return res
        .status(400)
        .json({ message: "Student is not enrolled in this course" });
    }

    course.students = course.students.filter(
      (id) => String(id) !== String(studentId)
    );
    await course.save();

    if (shouldDeleteStudent) {
      await Student.findOneAndUpdate(
        { _id: studentId, companyId, isDeleted: false },
        { isDeleted: true, updatedBy: req.user?._id }
      );
      await Course.updateMany(
        { companyId, students: studentId },
        { $pull: { students: studentId } }
      );

      return res.status(200).json({
        success: true,
        message: "Student deleted successfully",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Student removed from course successfully",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error removing student from course",
      error: error.message,
    });
  }
};




// ADD SYLLABUS MODULE
const addSyllabus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;

    const { title, description, topics, duration, order } = req.body;

    if (!title) {
      return res.status(400).json({
        message: "Syllabus module title is required",
      });
    }

    const course = await Course.findOne({
      _id: id,
      companyId,
    });

    if (!course) {
      return res.status(404).json({
        message: "Course not found",
      });
    }

    const syllabus = {
      title,
      description: description || "",
      topics: Array.isArray(topics) ? topics : [],
      duration: duration || 0,
      order: order ?? course.syllabus.length + 1,
    };

    course.syllabus.push(syllabus);

    await course.save();

    return res.status(201).json({
      message: "Syllabus module added successfully",
      syllabus: course.syllabus,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error adding syllabus",
      error: error.message,
    });
  }
};


// GET COURSE SYLLABUS
const getSyllabus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;

    const course = await Course.findOne({
      _id: id,
      companyId,
    }).select("title syllabus");

    if (!course) {
      return res.status(404).json({
        message: "Course not found",
      });
    }

    return res.status(200).json({
      courseTitle: course.title,
      syllabus: course.syllabus,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error fetching syllabus",
      error: error.message,
    });
  }
};


// UPDATE SYLLABUS MODULE
const updateSyllabus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id, syllabusId } = req.params;

    const course = await Course.findOne({
      _id: id,
      companyId,
    });

    if (!course) {
      return res.status(404).json({
        message: "Course not found",
      });
    }

    const syllabus = course.syllabus.id(syllabusId);

    if (!syllabus) {
      return res.status(404).json({
        message: "Syllabus module not found",
      });
    }

    const { title, description, topics, duration, order } = req.body;

    if (title !== undefined) syllabus.title = title;
    if (description !== undefined) syllabus.description = description;
    if (topics !== undefined) syllabus.topics = topics;
    if (duration !== undefined) syllabus.duration = duration;
    if (order !== undefined) syllabus.order = order;

    await course.save();

    return res.status(200).json({
      message: "Syllabus updated successfully",
      syllabus: course.syllabus,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error updating syllabus",
      error: error.message,
    });
  }
};


// DELETE SYLLABUS MODULE
const deleteSyllabus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id, syllabusId } = req.params;

    const course = await Course.findOne({
      _id: id,
      companyId,
    });

    if (!course) {
      return res.status(404).json({
        message: "Course not found",
      });
    }

    const syllabus = course.syllabus.id(syllabusId);

    if (!syllabus) {
      return res.status(404).json({
        message: "Syllabus module not found",
      });
    }

    syllabus.deleteOne();

    await course.save();

    return res.status(200).json({
      message: "Syllabus module deleted successfully",
      syllabus: course.syllabus,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error deleting syllabus",
      error: error.message,
    });
  }
};


const getSyllabusByCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { courseId } = req.params;

    if (!mongoose.isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course id" });
    }

    const course = await Course.findOne({ _id: courseId, companyId })
      .select("title syllabus")
      .lean();

    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }

    const syllabus = [...(course.syllabus || [])].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0)
    );

    return res.status(200).json({
      courseId: course._id,
      courseTitle: course.title,
      syllabus,
    });
  } catch (error) {
    console.error("getSyllabusByCourse:", error);
    return res.status(500).json({
      message: "Error fetching syllabus",
      error: error.message,
    });
  }
};



export {
  getAllCourses,
  getCourseById,
  createCourse,
  updateCourse,
  deleteCourse,
  addStudentToCourse,
  getCourseStudents,
  addOrCreateStudentInCourse,
  updateStudentInCourse,
  removeOrDeleteStudentInCourse,
  addSyllabus,
  getSyllabus,
  updateSyllabus,
  deleteSyllabus,
  getSyllabusByCourse
};



