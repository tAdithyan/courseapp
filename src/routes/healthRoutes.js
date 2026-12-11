
import express from "express";
import mongoose from "mongoose";

const router = express.Router();

// GET /api/v1/health
router.get("/", (req, res) => {
  const dbStatus =
    mongoose.connection.readyState === 1 ? "connected" : "disconnected";

  res.status(200).json({
    success: true,
    message: "Course Management API is running",
    server: "healthy",
    database: dbStatus,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

export default router;
