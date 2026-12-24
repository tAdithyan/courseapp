import Attendence from "../models/Attendence.js";



const createAttendence = async (req, res) => {
  try {
    const { studentId, courseId, date, status } = req.body;
    const attendence = await Attendence.create({ studentId, courseId, date, status });
    res.status(201).json(attendence);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};



const getAttendenceByStudentandCourseBasedonDate = async (req, res) => {
  try {
    const { studentId, courseId } = req.params;
    const { from, to } = req.query;
    const attendence = await Attendence.find({ studentId, courseId, date: { $gte: from, $lte: to } });
    res.status(200).json(attendence);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};


const getAttendenceByStudentandCourse = async (req, res) => {
  try {
    const { studentId, courseId } = req.params;
    const attendence = await Attendence.find({ studentId, courseId }).populate("courseId", "name");
    res.status(200).json(attendence);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
}



const getAttendenceByCourse = async (req, res) => {
  try {
    const { courseId } = req.params;
    const attendence = await Attendence.find({ courseId }).populate("studentId", "name");
    res.status(200).json(attendence);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
}


const getAttendenceByStudent = async (req, res) => {
  try {
    const { studentId } = req.params;   
    const attendence = await Attendence.find({ studentId }).populate("courseId", "name");
    res.status(200).json(attendence);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
}



const updateAttendence = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const attendence = await Attendence.findByIdAndUpdate(id, { status }, { new: true });
    res.status(200).json(attendence);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
}



 const getAttendanceByCourseAndDateRange = async (req, res) => {
  try {
    const { courseId } = req.params;
    const { from, to, date } = req.query;

    const startDate = from || date;
    const endDate = to || date;

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: "Both from and to dates (or date) are required",
      });
    }

    const attendance = await Attendence.find({
      courseId,
      date: {
        $gte: startDate,
        $lte: endDate,
      },
    }).sort({ date: 1 });

    return res.status(200).json({
      success: true,
      attendance,
    });
  } catch (error) {
    console.error("Get course attendance error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};



 const markCourseAttendance = async (req, res) => {
  try {
    const { courseId } = req.params;
    const { date, records } = req.body;

    // Validate date
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        success: false,
        message: "A valid date in YYYY-MM-DD format is required",
      });
    }

    // Validate records
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one student attendance record is required",
      });
    }

    const allowedStatuses = ["PRESENT", "ABSENT", "LATE"];

    for (const record of records) {
      if (!record.studentId || !allowedStatuses.includes(record.status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid student ID or attendance status",
        });
      }
    }

    // Prevent duplicate student entries in the same request
    const studentIds = records.map((record) => String(record.studentId));

    if (new Set(studentIds).size !== studentIds.length) {
      return res.status(400).json({
        success: false,
        message: "Duplicate student records found",
      });
    }

    // Update existing attendance or insert a new record
    const operations = records.map((record) => ({
      updateOne: {
        filter: {
          courseId,
          studentId: record.studentId,
          date,
        },
        update: {
          $set: {
            courseId,
            studentId: record.studentId,
            date,
            status: record.status,
          },
        },
        upsert: true,
      },
    }));

    await Attendence.bulkWrite(operations);

    const attendance = await Attendence.find({
      courseId,
      date,
    });

    return res.status(200).json({
      success: true,
      message: "Attendance marked successfully",
      attendance,
    });
  } catch (error) {
    console.error("Mark course attendance error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};


export {
  createAttendence,
    getAttendenceByStudentandCourse,
    getAttendenceByCourse,
    getAttendenceByStudent,
    updateAttendence,
    getAttendenceByStudentandCourseBasedonDate,
    getAttendanceByCourseAndDateRange,
    markCourseAttendance
}