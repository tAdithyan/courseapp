
import mongoose from "mongoose";
import Event from "../models/Event.js";

const ALLOWED_CATEGORIES = [
  "Meeting",
  "Workshop",
  "Holiday",
  "Exam",
  "Other",
];

// ========================================
// VALIDATE DATE
// ========================================

const isValidDate = (date) => {
  if (typeof date !== "string") return false;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const [year, month, day] = date.split("-").map(Number);

  const parsedDate = new Date(
    Date.UTC(year, month - 1, day)
  );

  return (
    parsedDate.getUTCFullYear() === year &&
    parsedDate.getUTCMonth() === month - 1 &&
    parsedDate.getUTCDate() === day
  );
};

// ========================================
// VALIDATE EVENT
// ========================================

const validateEvent = (data) => {
  const { title, date, category } = data;

  if (typeof title !== "string" || !title.trim()) {
    return "Event title is required";
  }

  if (!isValidDate(date)) {
    return "Invalid event date. Please use YYYY-MM-DD format.";
  }

  if (
    category !== undefined &&
    !ALLOWED_CATEGORIES.includes(category)
  ) {
    return "Invalid event category";
  }

  return null;
};

// ========================================
// CHECK COMPANY ID
// ========================================

const getCompanyId = (req) => {
  return req.companyId || req.company?._id;
};

// ========================================
// CREATE EVENT
// ========================================

export const createEvent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (
      !companyId ||
      !mongoose.Types.ObjectId.isValid(companyId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    const validationError = validateEvent(req.body);

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    const {
      title,
      date,
      time,
      category,
      description,
      location,
      assignedTo,
    } = req.body;

    const assignedAgentId =
      assignedTo && mongoose.Types.ObjectId.isValid(assignedTo)
        ? assignedTo
        : null;

    const event = await Event.create({
      title: title.trim(),
      date,
      time: time || "",
      category: category || "Other",
      description: description || "",
      location: location || "",
      assignedTo: assignedAgentId,

      // Company ID comes from authenticated token
      companyId,

      createdBy: req.user?._id || null,
    });

    const populated = await Event.findById(event._id)
      .populate("assignedTo", "name employeeCode role designation")
      .lean();

    return res.status(201).json({
      success: true,
      message: "Event created successfully",
      event: populated || event,
    });

  } catch (error) {
    console.error("Create event error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create event",
    });
  }
};

// ========================================
// GET ALL EVENTS FOR LOGGED-IN COMPANY
// ========================================

export const getEvents = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (
      !companyId ||
      !mongoose.Types.ObjectId.isValid(companyId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    const { category, from, to } = req.query;

    const filter = {
      companyId,
    };

    // Category filter
    if (category) {
      if (!ALLOWED_CATEGORIES.includes(category)) {
        return res.status(400).json({
          success: false,
          message: "Invalid event category",
        });
      }

      filter.category = category;
    }

    // Date filter
    if (from || to) {
      filter.date = {};

      if (from) {
        if (!isValidDate(from)) {
          return res.status(400).json({
            success: false,
            message: "Invalid from date. Use YYYY-MM-DD.",
          });
        }

        filter.date.$gte = from;
      }

      if (to) {
        if (!isValidDate(to)) {
          return res.status(400).json({
            success: false,
            message: "Invalid to date. Use YYYY-MM-DD.",
          });
        }

        filter.date.$lte = to;
      }
    }

    const events = await Event.find(filter)
      .populate("assignedTo", "name employeeCode role designation")
      .sort({ date: 1, time: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: events.length,
      events,
    });

  } catch (error) {
    console.error("Get events error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch events",
    });
  }
};

// ========================================
// GET SINGLE EVENT
// ========================================

export const getEventById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;

    if (
      !companyId ||
      !mongoose.Types.ObjectId.isValid(companyId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid event ID",
      });
    }

    const event = await Event.findOne({
      _id: id,
      companyId,
    })
      .populate("assignedTo", "name employeeCode role designation")
      .lean();

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    return res.status(200).json({
      success: true,
      event,
    });

  } catch (error) {
    console.error("Get event error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch event",
    });
  }
};

// ========================================
// UPDATE EVENT
// ========================================

export const updateEvent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;

    if (
      !companyId ||
      !mongoose.Types.ObjectId.isValid(companyId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid event ID",
      });
    }

    const allowedFields = [
      "title",
      "date",
      "time",
      "category",
      "description",
      "location",
      "assignedTo",
    ];

    const updates = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        if (field === "assignedTo") {
          updates.assignedTo =
            req.body.assignedTo &&
            mongoose.Types.ObjectId.isValid(req.body.assignedTo)
              ? req.body.assignedTo
              : null;
        } else {
          updates[field] = req.body[field];
        }
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid fields provided for update",
      });
    }

    const currentEvent = await Event.findOne({
      _id: id,
      companyId,
    });

    if (!currentEvent) {
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    const validationError = validateEvent({
      title: updates.title ?? currentEvent.title,
      date: updates.date ?? currentEvent.date,
      category: updates.category ?? currentEvent.category,
    });

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    if (updates.title !== undefined) {
      updates.title = updates.title.trim();
    }

    updates.updatedBy = req.user?._id || null;

    const event = await Event.findOneAndUpdate(
      {
        _id: id,
        companyId,
      },
      {
        $set: updates,
      },
      {
        new: true,
        runValidators: true,
      }
    ).populate("assignedTo", "name employeeCode role designation");

    return res.status(200).json({
      success: true,
      message: "Event updated successfully",
      event,
    });

  } catch (error) {
    console.error("Update event error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update event",
    });
  }
};

// ========================================
// DELETE EVENT
// ========================================

export const deleteEvent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;

    if (
      !companyId ||
      !mongoose.Types.ObjectId.isValid(companyId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid event ID",
      });
    }

    const event = await Event.findOneAndDelete({
      _id: id,
      companyId,
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Event deleted successfully",
    });

  } catch (error) {
    console.error("Delete event error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete event",
    });
  }
};
