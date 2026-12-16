const pool = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// Register a new user
const register = async (req, res) => {
    const { name, email, password } = req.body;

    // Validate required fields and input types
    if (
        typeof name !== 'string' ||
        typeof email !== 'string' ||
        typeof password !== 'string' ||
        !name.trim() ||
        !email.trim() ||
        !password
    ) {
        return res.status(400).json({
            success: false,
            message: 'Valid name, email and password are required'
        });
    }

    // Normalize input
    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    // Validate name length
    if (normalizedName.length > 100) {
        return res.status(400).json({
            success: false,
            message: 'Name must not exceed 100 characters'
        });
    }

    // Validate email length
    if (normalizedEmail.length > 255) {
        return res.status(400).json({
            success: false,
            message: 'Email must not exceed 255 characters'
        });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(normalizedEmail)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid email format'
        });
    }

    // Validate password length
    if (password.length < 8) {
        return res.status(400).json({
            success: false,
            message: 'Password must be at least 8 characters long'
        });
    }

    // bcrypt supports passwords up to 72 bytes
    if (Buffer.byteLength(password, 'utf8') > 72) {
        return res.status(400).json({
            success: false,
            message: 'Password must not exceed 72 bytes'
        });
    }

    try {
        // Check whether the email is already registered
        const [existingUsers] = await pool.execute(
            'SELECT id FROM users WHERE email = ?',
            [normalizedEmail]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'Email is already registered'
            });
        }

        // Hash the password before storing it
        const hashedPassword = await bcrypt.hash(password, 12);

        // Insert the new user into the database
        const [result] = await pool.execute(
            'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
            [normalizedName, normalizedEmail, hashedPassword]
        );

        // Send successful registration response
        return res.status(201).json({
            success: true,
            message: 'User registered successfully',
            user: {
                id: result.insertId,
                name: normalizedName,
                email: normalizedEmail
            }
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Email is already registered'
            });
        }

        console.error('Registration error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
};

// Login an existing user
const login = async (req, res) => {
    const { email, password } = req.body;

    // Validate required fields
    if (
        typeof email !== 'string' ||
        typeof password !== 'string' ||
        !email.trim() ||
        !password
    ) {
        return res.status(400).json({
            success: false,
            message: 'Email and password are required'
        });
    }

    const normalizedEmail = email.trim().toLowerCase();

    try {
        // Find user by email
        const [users] = await pool.execute(
            'SELECT id, name, email, password FROM users WHERE email = ?',
            [normalizedEmail]
        );

        // Check whether user exists
        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        const user = users[0];

        // Compare submitted password with stored hash
        const isPasswordValid = await bcrypt.compare(
            password,
            user.password
        );

        if (!isPasswordValid) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        // Ensure JWT secret is configured
        if (!process.env.JWT_SECRET) {
            console.error('JWT_SECRET is not configured');

            return res.status(500).json({
                success: false,
                message: 'Internal server error'
            });
        }

        // Generate authentication token
        const token = jwt.sign(
            { userId: user.id },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        // Send successful login response
        return res.status(200).json({
            success: true,
            message: 'Login successful',
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email
            }
        });

    } catch (error) {
        console.error('Login error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
};

module.exports = {
    register,
    login
};