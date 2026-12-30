
import express from 'express'
import cors from 'cors'
import pool from './db.js'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import authMiddleware from './middleware/authMiddleware.js'
import {
  calculateEqualSplit,
  calculateExactSplit,
  calculatePercentageSplit,
  simplifyDebts
} from './expenseUtils.js'

const app = express()
const PORT = process.env.PORT || 5001

// Middleware
app.use(cors())
app.use(express.json())

// Home route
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

// Protected test route
app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json({
    message: 'Authentication successful!',
    user: req.user
  })
})

// Signup route
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body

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

    const passwordHash = await bcrypt.hash(password, 10)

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

    const [rows] = await pool.query(
      `SELECT user_id, name, email, password_hash
       FROM users
       WHERE email = ?`,
      [cleanEmail]
    )

    if (rows.length === 0) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      })
    }

    const user = rows[0]

    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    )

    if (!passwordMatches) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      })
    }

    const token = jwt.sign(
      { userId: user.user_id },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    )

    res.json({
      message: 'Login successful!',
      token,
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

// Create group route (Protected)
app.post('/api/groups', authMiddleware, async (req, res) => {
  const { group_name } = req.body
  const created_by = req.user.userId

  if (
    typeof group_name !== 'string' ||
    !group_name.trim()
  ) {
    return res.status(400).json({
      message: 'A valid group_name is required.'
    })
  }

  const cleanGroupName = group_name.trim()

  let connection
  let transactionStarted = false

  try {
    connection = await pool.getConnection()

    await connection.beginTransaction()
    transactionStarted = true

    const [groupResult] = await connection.query(
      `INSERT INTO expense_groups (group_name, created_by)
       VALUES (?, ?)`,
      [cleanGroupName, created_by]
    )

    const groupId = groupResult.insertId

    await connection.query(
      `INSERT INTO group_members (group_id, user_id)
       VALUES (?, ?)`,
      [groupId, created_by]
    )

    await connection.commit()
    transactionStarted = false

    res.status(201).json({
      message: 'Group created successfully!',
      group: {
        group_id: groupId,
        group_name: cleanGroupName,
        created_by
      }
    })
  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback()
    }

    console.error('Create group error:', error.message)

    res.status(500).json({
      message: 'Something went wrong while creating the group.'
    })
  } finally {
    if (connection) {
      connection.release()
    }
  }
})

// Get user's groups (Protected)
app.get('/api/groups', authMiddleware, async (req, res) => {
  const userId = req.user.userId

  try {
    const [groups] = await pool.query(
      `SELECT
         g.group_id,
         g.group_name,
         g.created_by,
         g.created_at
       FROM expense_groups g
       JOIN group_members gm
         ON g.group_id = gm.group_id
       WHERE gm.user_id = ?
       ORDER BY g.created_at DESC`,
      [userId]
    )

    res.status(200).json({ groups })

  } catch (error) {
    console.error('Get groups error:', error.message)

    res.status(500).json({
      message: 'Something went wrong while fetching groups.'
    })
  }
})

// Get group expenses (Protected)
app.get('/api/expenses', authMiddleware, async (req, res) => {
  const groupId = Number(req.query.group_id)
  const userId = req.user.userId

  // Validate group ID
  if (!Number.isSafeInteger(groupId) || groupId <= 0) {
    return res.status(400).json({
      message: 'A valid group_id is required.'
    })
  }

  try {
    // Check whether the logged-in user belongs to this group
    const [members] = await pool.query(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ? AND user_id = ?`,
      [groupId, userId]
    )

    if (members.length === 0) {
      return res.status(403).json({
        message: 'You are not a member of this group.'
      })
    }

    // Fetch expenses, payer details and individual splits
    const [rows] = await pool.query(
      `SELECT
         e.expense_id,
         e.group_id,
         e.paid_by,
         e.description,
         e.amount_paise,
         e.created_at,
         payer.name AS paid_by_name,
         s.user_id AS split_user_id,
         participant.name AS split_user_name,
         s.amount_owed_paise
       FROM expenses e
       JOIN users payer
         ON e.paid_by = payer.user_id
       LEFT JOIN splits s
         ON e.expense_id = s.expense_id
       LEFT JOIN users participant
         ON s.user_id = participant.user_id
       WHERE e.group_id = ?
       ORDER BY e.created_at DESC, e.expense_id DESC`,
      [groupId]
    )

    // Organise database rows into individual expenses
    const expensesMap = new Map()

    for (const row of rows) {
      if (!expensesMap.has(row.expense_id)) {
        expensesMap.set(row.expense_id, {
          expense_id: row.expense_id,
          group_id: row.group_id,
          paid_by: row.paid_by,
          paid_by_name: row.paid_by_name,
          description: row.description,
          amount_paise: row.amount_paise,
          created_at: row.created_at,
          splits: []
        })
      }

      if (row.split_user_id !== null) {
        expensesMap.get(row.expense_id).splits.push({
          user_id: row.split_user_id,
          user_name: row.split_user_name,
          amount_owed_paise: row.amount_owed_paise
        })
      }
    }

    res.status(200).json({
      expenses: Array.from(expensesMap.values())
    })

  } catch (error) {
    console.error('Get expenses error:', error.message)

    res.status(500).json({
      message: 'Something went wrong while fetching expenses.'
    })
  }
})

// Get all members of a group
app.get('/api/groups/:groupId/members', authMiddleware, async (req, res) => {
  const groupId = Number(req.params.groupId)
  const userId = req.user.userId

  if (!Number.isInteger(groupId) || groupId <= 0) {
    return res.status(400).json({ message: 'Invalid group ID.' })
  }

  try {
    // Check whether the requesting user belongs to this group
    const [membership] = await pool.query(
      'SELECT user_id FROM group_members WHERE group_id = ? AND user_id = ?',
      [groupId, userId]
    )

    if (membership.length === 0) {
      return res.status(403).json({
        message: 'You are not a member of this group.'
      })
    }

    const [members] = await pool.query(
      `SELECT u.user_id, u.name, u.email
       FROM group_members gm
       JOIN users u ON gm.user_id = u.user_id
       WHERE gm.group_id = ?
       ORDER BY u.name`,
      [groupId]
    )

    res.status(200).json({ members })
  } catch (error) {
    console.error('Fetch group members error:', error)
    res.status(500).json({ message: 'Could not fetch group members.' })
  }
})


// Add an existing user to a group using their email
app.post('/api/groups/:groupId/members', authMiddleware, async (req, res) => {
  const groupId = Number(req.params.groupId)
  const requesterId = req.user.userId
  const { email } = req.body

  if (!Number.isInteger(groupId) || groupId <= 0) {
    return res.status(400).json({ message: 'Invalid group ID.' })
  }

  if (typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ message: 'Please provide an email address.' })
  }

  try {
    // Only existing group members can add another member
    const [membership] = await pool.query(
      'SELECT user_id FROM group_members WHERE group_id = ? AND user_id = ?',
      [groupId, requesterId]
    )

    if (membership.length === 0) {
      return res.status(403).json({
        message: 'You are not a member of this group.'
      })
    }

    // Find the registered user
    const [users] = await pool.query(
      'SELECT user_id, name, email FROM users WHERE email = ?',
      [email.trim().toLowerCase()]
    )

    if (users.length === 0) {
      return res.status(404).json({
        message: 'No registered user found with this email.'
      })
    }

    const newMember = users[0]

    // Prevent adding the same user twice
    const [existingMember] = await pool.query(
      'SELECT user_id FROM group_members WHERE group_id = ? AND user_id = ?',
      [groupId, newMember.user_id]
    )

    if (existingMember.length > 0) {
      return res.status(409).json({
        message: 'This user is already a member of the group.'
      })
    }

    await pool.query(
      'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
      [groupId, newMember.user_id]
    )

    res.status(201).json({
      message: 'Member added successfully.',
      member: newMember
    })
  } catch (error) {
    console.error('Add group member error:', error)
    res.status(500).json({ message: 'Could not add group member.' })
  }
})

// Add expense route (Protected)
app.post('/api/expenses', authMiddleware, async (req, res) => {
  const {
    group_id,
    description,
    amount_paise,
    split_type,
    splits
  } = req.body || {}

  // Payer ID comes from verified JWT
  const paid_by = req.user.userId

  // Validate basic expense details
  if (
    !Number.isInteger(group_id) ||
    group_id <= 0 ||
    typeof description !== 'string' ||
    !description.trim() ||
    !Number.isSafeInteger(amount_paise) ||
    amount_paise <= 0 ||
    !['equal', 'exact', 'percentage'].includes(split_type) ||
    !Array.isArray(splits) ||
    splits.length === 0
  ) {
    return res.status(400).json({
      message: 'Invalid expense details.'
    })
  }

  // Validate participant IDs
  const userIds = splits.map(split => split.user_id)

  if (
    userIds.some(id => !Number.isInteger(id) || id <= 0) ||
    new Set(userIds).size !== userIds.length
  ) {
    return res.status(400).json({
      message: 'Invalid or duplicate split participants.'
    })
  }

  // Calculate individual shares
  let calculatedSplits

  try {
    if (split_type === 'equal') {
      calculatedSplits = calculateEqualSplit(
        amount_paise,
        userIds
      )
    } else if (split_type === 'exact') {
      if (
        splits.some(split =>
          !Number.isSafeInteger(split.amount_owed_paise) ||
          split.amount_owed_paise <= 0
        )
      ) {
        throw new Error(
          'Every exact split amount must be a positive integer.'
        )
      }

      calculatedSplits = calculateExactSplit(
        splits,
        amount_paise
      )
    } else {
      if (
        splits.some(split =>
          typeof split.percentage !== 'number' ||
          !Number.isFinite(split.percentage) ||
          split.percentage <= 0 ||
          split.percentage > 100
        )
      ) {
        throw new Error(
          'Every percentage must be greater than 0 and at most 100.'
        )
      }

      calculatedSplits = calculatePercentageSplit(
        amount_paise,
        splits
      )
    }

    // Every participant must have a positive share
    if (
      calculatedSplits.some(split =>
        !Number.isSafeInteger(split.amount_owed_paise) ||
        split.amount_owed_paise <= 0
      )
    ) {
      throw new Error(
        'Every participant must have a positive share.'
      )
    }
  } catch (error) {
    return res.status(400).json({
      message: error.message
    })
  }

  let connection
  let transactionStarted = false

  try {
    connection = await pool.getConnection()

    // Check payer and participants belong to this group
    const memberIdsToCheck = [...new Set([
      paid_by,
      ...userIds
    ])]

    const placeholders = memberIdsToCheck
      .map(() => '?')
      .join(', ')

    const [members] = await connection.query(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ?
       AND user_id IN (${placeholders})`,
      [group_id, ...memberIdsToCheck]
    )

    if (members.length !== memberIdsToCheck.length) {
      return res.status(403).json({
        message: 'Payer and all split participants must belong to this group.'
      })
    }

    // Start transaction
    await connection.beginTransaction()
    transactionStarted = true

    // Insert expense
    const [expenseResult] = await connection.query(
      `INSERT INTO expenses
       (group_id, paid_by, description, amount_paise)
       VALUES (?, ?, ?, ?)`,
      [
        group_id,
        paid_by,
        description.trim(),
        amount_paise
      ]
    )

    const expenseId = expenseResult.insertId

    // Insert individual splits
    for (const split of calculatedSplits) {
      await connection.query(
        `INSERT INTO splits
         (expense_id, user_id, amount_owed_paise)
         VALUES (?, ?, ?)`,
        [
          expenseId,
          split.user_id,
          split.amount_owed_paise
        ]
      )
    }

    // Commit transaction
    await connection.commit()
    transactionStarted = false

    res.status(201).json({
      message: 'Expense added successfully!',
      expense: {
        expense_id: expenseId,
        group_id,
        paid_by,
        description: description.trim(),
        amount_paise,
        split_type,
        splits: calculatedSplits
      }
    })
  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback()
    }

    console.error('Add expense error:', error.message)

    res.status(500).json({
      message: 'Something went wrong while adding the expense.'
    })
  } finally {
    if (connection) {
      connection.release()
    }
  }
})

// Delete expense route (Protected)
app.delete('/api/expenses/:expenseId', authMiddleware, async (req, res) => {
  const expenseId = Number(req.params.expenseId)
  const userId = req.user.userId

  if (!Number.isSafeInteger(expenseId) || expenseId <= 0) {
    return res.status(400).json({
      message: 'A valid expense ID is required.'
    })
  }

  let connection
  let transactionStarted = false

  try {
    connection = await pool.getConnection()

    await connection.beginTransaction()
    transactionStarted = true

    // Find the expense and lock its row
    const [expenses] = await connection.query(
      `SELECT expense_id, paid_by
       FROM expenses
       WHERE expense_id = ?
       FOR UPDATE`,
      [expenseId]
    )

    if (expenses.length === 0) {
      await connection.rollback()
      transactionStarted = false

      return res.status(404).json({
        message: 'Expense not found.'
      })
    }

    // Only the person who paid can delete this expense
    if (expenses[0].paid_by !== userId) {
      await connection.rollback()
      transactionStarted = false

      return res.status(403).json({
        message: 'Only the person who paid for this expense can delete it.'
      })
    }

    // Delete associated splits first
    await connection.query(
      'DELETE FROM splits WHERE expense_id = ?',
      [expenseId]
    )

    // Delete the expense
    await connection.query(
      'DELETE FROM expenses WHERE expense_id = ?',
      [expenseId]
    )

    await connection.commit()
    transactionStarted = false

    res.json({
      message: 'Expense deleted successfully!',
      expense_id: expenseId
    })

  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback()
    }

    console.error('Delete expense error:', error.message)

    res.status(500).json({
      message: 'Something went wrong while deleting the expense.'
    })
  } finally {
    if (connection) {
      connection.release()
    }
  }
})

// Edit expense route (Protected)
app.put('/api/expenses/:expenseId', authMiddleware, async (req, res) => {
  const expenseId = Number(req.params.expenseId)
  const userId = req.user.userId

  const {
    description,
    amount_paise,
    split_type,
    splits
} = req.body || {}
  // Validate expense ID
  if (!Number.isSafeInteger(expenseId) || expenseId <= 0) {
    return res.status(400).json({
      message: 'A valid expense ID is required.'
    })
  }

  // Validate updated expense details
  if (
    typeof description !== 'string' ||
    !description.trim() ||
    !Number.isSafeInteger(amount_paise) ||
    amount_paise <= 0 ||
    !['equal', 'exact', 'percentage'].includes(split_type) ||
    !Array.isArray(splits) ||
    splits.length === 0 ||
    splits.some(split => !split || typeof split !== 'object')
  ) {
    return res.status(400).json({
      message: 'Invalid updated expense details.'
    })
  }

  // Validate participant IDs
  const userIds = splits.map(split => split.user_id)

  if (
    userIds.some(id => !Number.isSafeInteger(id) || id <= 0) ||
    new Set(userIds).size !== userIds.length
  ) {
    return res.status(400).json({
      message: 'Invalid or duplicate split participants.'
    })
  }

  // Calculate updated splits
  let calculatedSplits

  try {
    if (split_type === 'equal') {
      calculatedSplits = calculateEqualSplit(
        amount_paise,
        userIds
      )
    } else if (split_type === 'exact') {
      if (
        splits.some(split =>
          !Number.isSafeInteger(split.amount_owed_paise) ||
          split.amount_owed_paise <= 0
        )
      ) {
        throw new Error(
          'Every exact split amount must be a positive integer.'
        )
      }

      calculatedSplits = calculateExactSplit(
        splits,
        amount_paise
      )
    } else {
      if (
        splits.some(split =>
          typeof split.percentage !== 'number' ||
          !Number.isFinite(split.percentage) ||
          split.percentage <= 0 ||
          split.percentage > 100
        )
      ) {
        throw new Error(
          'Every percentage must be greater than 0 and at most 100.'
        )
      }

      calculatedSplits = calculatePercentageSplit(
        amount_paise,
        splits
      )
    }

    if (
      calculatedSplits.some(split =>
        !Number.isSafeInteger(split.amount_owed_paise) ||
        split.amount_owed_paise <= 0
      )
    ) {
      throw new Error(
        'Every participant must have a positive share.'
      )
    }
  } catch (error) {
    return res.status(400).json({
      message: error.message
    })
  }

  let connection
  let transactionStarted = false

  try {
    connection = await pool.getConnection()

    await connection.beginTransaction()
    transactionStarted = true

    // Find and lock the expense
    const [expenses] = await connection.query(
      `SELECT expense_id, group_id, paid_by
       FROM expenses
       WHERE expense_id = ?
       FOR UPDATE`,
      [expenseId]
    )

    if (expenses.length === 0) {
      await connection.rollback()
      transactionStarted = false

      return res.status(404).json({
        message: 'Expense not found.'
      })
    }

    const existingExpense = expenses[0]

    // Only the original payer can edit this expense
    if (existingExpense.paid_by !== userId) {
      await connection.rollback()
      transactionStarted = false

      return res.status(403).json({
        message: 'Only the person who paid for this expense can edit it.'
      })
    }

    // Check that all participants belong to the expense group
    const memberIdsToCheck = [...new Set([
      userId,
      ...userIds
    ])]

    const placeholders = memberIdsToCheck
      .map(() => '?')
      .join(', ')

    const [members] = await connection.query(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ?
       AND user_id IN (${placeholders})`,
      [existingExpense.group_id, ...memberIdsToCheck]
    )

    if (members.length !== memberIdsToCheck.length) {
      await connection.rollback()
      transactionStarted = false

      return res.status(403).json({
        message: 'Payer and all split participants must belong to this group.'
      })
    }

    // Update the expense details
    await connection.query(
      `UPDATE expenses
       SET description = ?, amount_paise = ?
       WHERE expense_id = ?`,
      [
        description.trim(),
        amount_paise,
        expenseId
      ]
    )

    // Remove old splits
    await connection.query(
      'DELETE FROM splits WHERE expense_id = ?',
      [expenseId]
    )

    // Insert recalculated splits
    for (const split of calculatedSplits) {
      await connection.query(
        `INSERT INTO splits
         (expense_id, user_id, amount_owed_paise)
         VALUES (?, ?, ?)`,
        [
          expenseId,
          split.user_id,
          split.amount_owed_paise
        ]
      )
    }

    await connection.commit()
    transactionStarted = false

    res.status(200).json({
      message: 'Expense updated successfully!',
      expense: {
        expense_id: expenseId,
        group_id: existingExpense.group_id,
        paid_by: existingExpense.paid_by,
        description: description.trim(),
        amount_paise,
        split_type,
        splits: calculatedSplits
      }
    })

  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback()
    }

    console.error('Edit expense error:', error.message)

    res.status(500).json({
      message: 'Something went wrong while updating the expense.'
    })
  } finally {
    if (connection) {
      connection.release()
    }
  }
})

app.get('/api/groups/:groupId/settlements', authMiddleware, async (req, res) => {
  try {
    const groupId = Number(req.params.groupId)
    const currentUserId = req.user.userId

    if (!Number.isInteger(groupId) || groupId <= 0) {
      return res.status(400).json({
        message: 'Invalid group ID.'
      })
    }

    // Check whether the logged-in user belongs to this group
    const [membership] = await pool.query(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ? AND user_id = ?`,
      [groupId, currentUserId]
    )

    if (membership.length === 0) {
      return res.status(403).json({
        message: 'You are not a member of this group.'
      })
    }

    // Calculate how much each member paid and owes
    const [balances] = await pool.query(
  `SELECT
    gm.user_id,
    u.name,

    COALESCE((
      SELECT SUM(e.amount_paise)
      FROM expenses e
      WHERE e.group_id = gm.group_id
      AND e.paid_by = gm.user_id
    ), 0) AS total_paid_paise,

    COALESCE((
      SELECT SUM(s.amount_owed_paise)
      FROM expenses e
      JOIN splits s ON e.expense_id = s.expense_id
      WHERE e.group_id = gm.group_id
      AND s.user_id = gm.user_id
    ), 0) AS total_owed_paise,

    COALESCE((
      SELECT SUM(st.amount_paise)
      FROM settlements st
      WHERE st.group_id = gm.group_id
      AND st.from_user_id = gm.user_id
    ), 0) AS settlements_paid_paise,

    COALESCE((
      SELECT SUM(st.amount_paise)
      FROM settlements st
      WHERE st.group_id = gm.group_id
      AND st.to_user_id = gm.user_id
    ), 0) AS settlements_received_paise

   FROM group_members gm
   JOIN users u ON gm.user_id = u.user_id
   WHERE gm.group_id = ?
   ORDER BY gm.user_id`,
  [groupId]
)
    const netBalances = balances.map(person => ({
  user_id: person.user_id,
  name: person.name,
  net_balance_paise:
    Number(person.total_paid_paise) -
    Number(person.total_owed_paise) +
    Number(person.settlements_paid_paise) -
    Number(person.settlements_received_paise)
}))

    // Generate simplified payment suggestions
    const settlements = simplifyDebts(netBalances)

    res.json({
      group_id: groupId,
      balances: netBalances,
      settlements
    })

  } catch (error) {
    console.error('Settlement calculation error:', error.message)

    res.status(500).json({
      message: 'Could not calculate settlements.'
    })
  }
})
app.post('/api/groups/:groupId/settlements', authMiddleware, async (req, res) => {
  try {
    const groupId = Number(req.params.groupId)
    const { from_user_id, to_user_id, amount_paise } = req.body
    const recordedBy = req.user.userId

    if (
      !Number.isInteger(groupId) || groupId <= 0 ||
      !Number.isSafeInteger(from_user_id) ||
      !Number.isSafeInteger(to_user_id) ||
      from_user_id <= 0 ||
      to_user_id <= 0 ||
      from_user_id === to_user_id ||
      !Number.isSafeInteger(amount_paise) ||
      amount_paise <= 0
    ) {
      return res.status(400).json({
        message: 'Invalid settlement details.'
      })
    }

    // Verify all participants belong to this group
    const [members] = await pool.query(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ?
       AND user_id IN (?, ?, ?)`,
      [groupId, from_user_id, to_user_id, recordedBy]
    )

    const requiredMembers = new Set([
  from_user_id,
  to_user_id,
  recordedBy
])

if (members.length !== requiredMembers.size) {
  return res.status(403).json({
    message: 'All participants must belong to this group.'
  })
}

    // Save the settlement
    await pool.query(
      `INSERT INTO settlements
       (group_id, from_user_id, to_user_id, amount_paise, recorded_by)
       VALUES (?, ?, ?, ?, ?)`,
      [groupId, from_user_id, to_user_id, amount_paise, recordedBy]
    )

    res.status(201).json({
      message: 'Settlement recorded successfully!'
    })

  } catch (error) {
    console.error('Settlement recording error:', error.message)

    res.status(500).json({
      message: 'Could not record settlement.'
    })
  }
})
// start server
const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
})
server.on('error', (error) => {
  console.error('Server error:', error)
})