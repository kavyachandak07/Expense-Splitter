const express = require("express");
const cors = require("cors");
require("dotenv").config();
const pool = require("./db/db");
const authRoutes = require("./routes/auth");

const app = express();
app.use(cors());
app.use(express.json());
app.use("/auth", authRoutes);

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.get("/db-test", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT COUNT(*) AS users FROM users");
    res.json({ db: "connected", users: rows[0].users });
  } catch (err) {
    console.error(err);
    res.status(500).json({ db: "error", message: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));