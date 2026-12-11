import mongoose from "mongoose";

export const getHealth = (req, res) => {
  const databaseConnected =
    mongoose.connection.readyState === 1;

  return res.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    message: "Course Management API",
    server: "running",
    database: databaseConnected ? "connected" : "disconnected",
    environment: process.env.NODE_ENV,
    timestamp: new Date().toISOString()
  });
};
