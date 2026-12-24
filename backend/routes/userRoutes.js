
const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Create a new user
router.post('/', async (req, res) => {
    try {
        const { name, email } = req.body;

        if (!name || !email) {
            return res.status(400).json({
                message: 'Name and email are required.'
            });
        }

        const [result] = await db.query(
            'INSERT INTO Users (name, email) VALUES (?, ?)',
            [name, email]
        );

        res.status(201).json({
            message: 'User created successfully.',
            user_id: result.insertId,
            name,
            email
        });
    } catch (error) {
        console.error(error);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                message: 'Email already exists.'
            });
        }

        res.status(500).json({
            message: 'Failed to create user.'
        });
    }
});

// Get all users
router.get('/', async (req, res) => {
    try {
        const [users] = await db.query(
            'SELECT * FROM Users ORDER BY user_id'
        );

        res.json(users);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to fetch users.'
        });
    }
});

// Get user by ID
router.get('/:id', async (req, res) => {
    try {
        const [users] = await db.query(
            'SELECT * FROM Users WHERE user_id = ?',
            [req.params.id]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: 'User not found.'
            });
        }

        res.json(users[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to fetch user.'
        });
    }
});

module.exports = router;