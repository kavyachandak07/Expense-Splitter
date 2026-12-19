
import express from 'express'
import cors from 'cors'
import pool from './db.js'
import bcrypt from 'bcryptjs'

const app = express()
const PORT = process.env.PORT || 5001

// Middleware
app.use(cors())
app.use(express.json())

// Home route: check if backend is running
app.get('/', (req, res) => {
  res.send('Expense Splitter backend is running!')
})

// Database health-check route
app.get('/api/health/db', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT DATABASE() AS databaseName'
    )

    res.json({
      message: 'MySQL connected successfully!',
      database: rows[0].databaseName
    })
  } catch (error) {
    console.error('Database connection failed:', error.message)

    res.status(500).json({
      message: 'Database connection failed'
    })
  }
})

// Signup route
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body

    // Validate input
    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !name.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: 'Name, email and password are required.'
      })
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: 'Password must be at least 8 characters.'
      })
    }

    const cleanName = name.trim()
    const cleanEmail = email.trim().toLowerCase()

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10)

    // Insert user into MySQL
    const [result] = await pool.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES (?, ?, ?)`,
      [cleanName, cleanEmail, passwordHash]
    )

    res.status(201).json({
      message: 'Account created successfully!',
      user: {
        user_id: result.insertId,
        name: cleanName,
        email: cleanEmail
      }
    })

  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        message: 'This email is already registered.'
      })
    }

    console.error('Signup error:', error.message)

    res.status(500).json({
      message: 'Something went wrong during signup.'
    })
  }
})
// Login route
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body

    // Validate input
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: 'Email and password are required.'
      })
    }

    const cleanEmail = email.trim().toLowerCase()

    // Look up the user by email
    const [rows] = await pool.query(
      `SELECT user_id, name, email, password_hash
       FROM users
       WHERE email = ?`,
      [cleanEmail]
    )

    // No such email: same message as a wrong password
    if (rows.length === 0) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      })
    }

    const user = rows[0]

    // Compare typed password with the stored hash
    const passwordMatches = await bcrypt.compare(password, user.password_hash)

    if (!passwordMatches) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      })
    }

    // Success: send back user info WITHOUT the hash
    res.json({
      message: 'Login successful!',
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email
      }
    })

  } catch (error) {
    console.error('Login error:', error.message)

    res.status(500).json({
      message: 'Something went wrong during login.'
    })
  }
})
// Create group route
app.post('/api/groups', async (req, res) => {
  const { group_name, created_by } = req.body

  // Validate input
  if (
    typeof group_name !== 'string' ||
    !group_name.trim() ||
    !Number.isInteger(created_by)
  ) {
    return res.status(400).json({
      message: 'group_name and a numeric created_by are required.'
    })
  }

  const cleanGroupName = group_name.trim()
  const connection = await pool.getConnection()

  try {
    await connection.beginTransaction()

    // 1. Create the group
    const [groupResult] = await connection.query(
      `INSERT INTO expense_groups (group_name, created_by)
       VALUES (?, ?)`,
      [cleanGroupName, created_by]
    )

    const groupId = groupResult.insertId

    // 2. Add the creator as the first member
    await connection.query(
      `INSERT INTO group_members (group_id, user_id)
       VALUES (?, ?)`,
      [groupId, created_by]
    )

    await connection.commit()

    res.status(201).json({
      message: 'Group created successfully!',
      group: {
        group_id: groupId,
        group_name: cleanGroupName,
        created_by
      }
    })

  } catch (error) {
    await connection.rollback()

    // created_by does not match any real user
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(404).json({
        message: 'User not found.'
      })
    }

    console.error('Create group error:', error.message)

    res.status(500).json({
      message: 'Something went wrong while creating the group.'
    })
  } finally {
    connection.release()
  }
})
// Start server (keep this at the bottom)
const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
})

server.on('error', (error) => {
  console.error('Server error:', error)
})
