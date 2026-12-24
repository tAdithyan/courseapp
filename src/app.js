
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import dotenv from "dotenv";

import connectDB from "./config/db.js";
import healthRoutes from "./routes/healthRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import eventRoutes from "./routes/eventRoutes.js";
import employeeRoutes from "./routes/employeeRoutes.js";
import companyRoutes from "./routes/companyRoutes.js";
import subscriptionRoutes from "./routes/subscriptionRoutes.js";
import studentRoutes from "./routes/studentRoutes.js";
import courseRoutes from "./routes/courseRoutes.js";
import installmentRoutes from './routes/installmentRoutes.js'
import attendenceRoutes from './routes/attendece.js'
import schoolRoutes from './routes/schoolRoutes.js'
import schoolVisitRoutes from "./routes/schoolVisitRoutes.js";
import leaveRoutes from "./routes/leaveRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import supplierRoutes from "./routes/supplierRoutes.js";
import customerRoutes from "./routes/customerRoutes.js";
import purchaseRoutes from "./routes/purchaseRoutes.js";
import saleRoutes from "./routes/saleRoutes.js";
import stockRoutes from "./routes/stockRoutes.js";
import inventoryRoutes from "./routes/inventoryRoutes.js";
import workshopRoutes from "./routes/workshopRoutes.js";
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(helmet());

// Local client addresses, plus the deployed client from CLIENT_URL.
const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "courseapp-clint-tvxg.vercel.app",
  ...(process.env.CLIENT_URL || "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean),
];

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV === "development") {
  app.use(morgan("dev"));
}

// API routes
app.use("/api/v1/health", healthRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/events", eventRoutes);
app.use("/api/v1/employees", employeeRoutes);
app.use("/api/companies", companyRoutes);
app.use("/api/subscriptions", subscriptionRoutes);
app.use("/api/v1/students", studentRoutes);
app.use("/api/v1/courses", courseRoutes);
app.use("/api/v1/installments", installmentRoutes);
app.use("/api/v1/attendance", attendenceRoutes);
app.use("/api/v1/schools", schoolRoutes);
app.use("/api/v1/school-visits", schoolVisitRoutes);
app.use("/api/v1/leaves", leaveRoutes);
app.use("/api/v1/products", productRoutes);
app.use("/api/v1/categories", categoryRoutes);
app.use("/api/v1/suppliers", supplierRoutes);
app.use("/api/v1/customers", customerRoutes);
app.use("/api/v1/purchases", purchaseRoutes);
app.use("/api/v1/sales", saleRoutes);
app.use("/api/v1/stock", stockRoutes);
app.use("/api/v1/inventory", inventoryRoutes);
app.use("/api/v1/workshops", workshopRoutes);
app.use("/api/v1/health", healthRoutes);
// Root route
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Course Management API is running",
    version: "1.0.0"
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found"
  });
});

// Global error handler
app.use((error, req, res, next) => {
  console.error(error);

  res.status(error.status || 500).json({
    success: false,
    message:
      process.env.NODE_ENV === "development"
        ? error.message
        : "Internal server error"
  });
});

// Start application
const startServer = async () => {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is missing in .env");
    }

    await connectDB();

    // Listen on all interfaces so physical devices and emulators can reach the
    // server over the local network (not just localhost / 127.0.0.1).
    app.listen(PORT, "0.0.0.0", () => {
      console.log("----------------------------------");
      console.log("COURSE MANAGEMENT API");
      console.log("----------------------------------");
      console.log(`Server: http://0.0.0.0:${PORT}  (all interfaces)`);
      console.log(`Environment: ${process.env.NODE_ENV}`);
      console.log("----------------------------------");
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
