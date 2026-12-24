import express from "express";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import groupRoutes from "./routes/group.routes.js";
import expenseRoutes from "./routes/expense.routes.js";

const app = express();

// Middleware
app.use(express.json());

// API routes
app.use("/api/v1", healthRoutes);
app.use("/api/v1/groups", groupRoutes);
app.use("/api/v1/groups", expenseRoutes);
app.use("/api/v1/auth", authRoutes);

// Root endpoint
app.get("/", (req, res) => {
  res.send("Expense Splitter API is running!");
});

// Handle unknown routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
  });
});

// Centralized error handler
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err);

  res.status(500).json({
    success: false,
    message: "Internal server error",
  });
});

export default app;
