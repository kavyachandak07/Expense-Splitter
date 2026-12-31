
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const db = require('./config/db');

// Import all route files
const userRoutes = require('./routes/userRoutes');
const groupRoutes = require('./routes/groupRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const settlementRoutes = require('./routes/settlementRoutes');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Home route
app.get('/', (req, res) => {
    res.json({
        message: 'Expense Splitter API is running!'
    });
});

// Health check
app.get('/api/health', async (req, res) => {
    try {
        await db.query('SELECT 1');

        res.json({
            status: 'success',
            message: 'Backend and database are working!'
        });
    } catch (error) {
        console.error('Health check failed:', error.message);

        res.status(500).json({
            status: 'error',
            message: 'Database connection failed.'
        });
    }
});

// API routes
app.use('/api/users', userRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/settlements', settlementRoutes);

// Handle unknown routes
app.use((req, res) => {
    res.status(404).json({
        message: `Route not found: ${req.method} ${req.originalUrl}`
    });
});

// Handle server errors
app.use((err, req, res, next) => {
    console.error('Server error:', err);

    res.status(500).json({
        message: 'Internal server error.'
    });
});

// Start server
const PORT = process.env.PORT || 5000;

async function startServer() {
    try {
        await db.query('SELECT 1');

        console.log('MySQL database connected successfully.');

        app.listen(PORT, () => {
            console.log(`Server running on http://localhost:${PORT}`);
        });

    } catch (error) {
        console.error('Unable to connect to MySQL:', error.message);
        process.exit(1);
    }
}

startServer();
