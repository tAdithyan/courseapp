import Student from '../models/Student.js';
import Course from '../models/Course.js';
import School from '../models/School.js';


const getCompanyId = (req) => {
  return req.companyId || req.company?._id;
};

export const generateNextStudentCode = async (companyId) => {
  const lastStudent = await Student.findOne({
    companyId,
    studentCode: { $regex: /^STDNT\d+$/ },
  }).sort({ studentCode: -1 });

  let nextNumber = 1;

  if (lastStudent?.studentCode) {
    const lastNumber = parseInt(
      lastStudent.studentCode.replace("STDNT", ""),
      10
    );
    if (!Number.isNaN(lastNumber)) {
      nextNumber = lastNumber + 1;
    }
  }

  return `STDNT${String(nextNumber).padStart(3, "0")}`;
};

const getStudents = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { studentType, schoolId } = req.query;

    const filter = { isDeleted: false, companyId };
    if (studentType === "COMPANY" || studentType === "SCHOOL") {
      filter.studentType = studentType;
    }
    if (schoolId) {
      filter.schoolId = schoolId;
    }

    const students = await Student.find(filter);
    res.status(200).json(students);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};






const CreateStudent = async (req, res) => {
  try {
    const companyId =
      req.user?.companyId || req.companyId || req.company?._id;

    const userId = req.user?._id;

    if (!companyId || !userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication information missing",
      });
    }

    const {
      studentCode: rawStudentCode,
      name,
      email,
      phone,
      guardianName,
      guardianPhone,
      schoolName,
      studentType,
      schoolId,
      classId,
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

    const resolvedType =
      studentType === "SCHOOL" || schoolId ? "SCHOOL" : "COMPANY";

    const student = await Student.create({
      companyId,
      studentCode,
      name: name.trim(),
      email,
      phone,
      guardianName,
      guardianPhone,
      schoolName,
      studentType: resolvedType,
      schoolId: schoolId || null,
      classId: classId || null,
      courseName,
      admissionDate,
      status,
      address,
      createdBy: userId,
    });

    return res.status(201).json({
      success: true,
      message: "Student created successfully",
      student,
    });

  } catch (error) {
    console.error("Create student error:", error);

    return res.status(400).json({
      success: false,
      message:
        error.code === 11000
          ? "Student code already exists. Please try again."
          : error.message,
    });
  }
};





const updateStudent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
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
      { _id: id, companyId, isDeleted: false },
      updates,
      { new: true }
    );

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    res.status(200).json(student);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

const deleteStudent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    const student = await Student.findOneAndUpdate(
      { _id: id, companyId, isDeleted: false },
      { isDeleted: true, updatedBy: req.user?._id },
      { new: true }
    );

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    await Course.updateMany(
      { companyId, students: student._id },
      { $pull: { students: student._id } }
    );

    await School.updateMany(
      { companyId, "classes.students.studentId": student._id },
      { $pull: { "classes.$[].students": { studentId: student._id } } }
    );

    res.status(200).json(student);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};



const getStudentById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    const student = await Student.findOne({ _id: id, companyId, isDeleted: false });
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }
    res.status(200).json(student);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};


const getCoursesByStudentId = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;

    const student = await Student.findOne({
      _id: id,
      companyId,
      isDeleted: false,
    });

    if (!student) {
      return res.status(404).json({
        message: "Student not found",
      });
    }

    const courses = await Course.find({
      companyId,
      students: student._id,
    })
      .sort({ createdAt: -1 })
      .lean();

    const progressMap = new Map(
      (student.courseProgress || []).map((entry) => [
        String(entry.courseId),
        entry,
      ])
    );

    const enriched = courses.map((course) => {
      const progress = progressMap.get(String(course._id));
      return {
        ...course,
        expectedCompletionDate: progress?.expectedCompletionDate ?? null,
        completedDate: progress?.completedDate ?? null,
      };
    });

    return res.status(200).json(enriched);
  } catch (error) {
    console.error("Error fetching student courses:", error);

    return res.status(500).json({
      message: "Error fetching student courses",
      error: error.message,
    });
  }
};


const removeStudentFromCourse = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { courseId, studentId } = req.params;

    const course = await Course.findOne({
      _id: courseId,
      companyId,
    });

    if (!course) {
      return res.status(404).json({
        message: "Course not found",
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

    const isEnrolled = course.students.some(
      (id) => String(id) === String(studentId)
    );

    if (!isEnrolled) {
      return res.status(400).json({
        message: "Student is not enrolled in this course",
      });
    }

    course.students = course.students.filter(
      (id) => String(id) !== String(studentId)
    );

    await course.save();

    return res.status(200).json({
      message: "Student removed from course successfully",
    });
  } catch (error) {
    console.error(
      "Error removing student from course:",
      error
    );

    return res.status(500).json({
      message: "Error removing student from course",
      error: error.message,
    });
  }
};


const updateCourseCompletion = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { studentId, courseId } = req.params;
    const { expectedCompletionDate, completedDate } = req.body;

    const student = await Student.findOne({
      _id: studentId,
      companyId,
      isDeleted: false,
    });

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    const existing = student.courseProgress.find(
      (entry) => String(entry.courseId) === String(courseId)
    );

    if (existing) {
      existing.expectedCompletionDate = expectedCompletionDate ?? null;
      existing.completedDate = completedDate ?? null;
    } else {
      student.courseProgress.push({
        courseId,
        expectedCompletionDate: expectedCompletionDate ?? null,
        completedDate: completedDate ?? null,
      });
    }

    await student.save();

    return res.status(200).json({
      success: true,
      message: "Course completion dates updated",
      expectedCompletionDate: expectedCompletionDate ?? null,
      completedDate: completedDate ?? null,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error updating completion dates",
      error: error.message,
    });
  }
};


export { getStudents, CreateStudent, updateStudent, deleteStudent, getStudentById, getCoursesByStudentId, removeStudentFromCourse, updateCourseCompletion };







