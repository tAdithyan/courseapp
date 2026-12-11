import Course from "../models/Course.js";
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
  addSyllabus,
  getSyllabus,
  updateSyllabus,
  deleteSyllabus,
  getSyllabusByCourse
};



