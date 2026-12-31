
const express = require('express');
const router = express.Router();
const db = require('../config/db');

// CREATE GROUP
router.post('/', async (req, res) => {
    const { group_name, created_by, member_ids = [] } = req.body;

    if (!group_name || !created_by) {
        return res.status(400).json({
            message: 'Group name and creator ID are required.'
        });
    }

    if (!Array.isArray(member_ids)) {
        return res.status(400).json({
            message: 'Member IDs must be an array.'
        });
    }

    const creatorId = Number(created_by);
    const allMembers = [...new Set([
        creatorId,
        ...member_ids.map(Number)
    ])];

    if (
        !Number.isInteger(creatorId) ||
        creatorId <= 0 ||
        allMembers.some(id => !Number.isInteger(id) || id <= 0)
    ) {
        return res.status(400).json({
            message: 'Invalid user IDs.'
        });
    }

    let connection;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        // Check whether all selected users exist
        const [users] = await connection.query(
            'SELECT user_id FROM Users WHERE user_id IN (?)',
            [allMembers]
        );

        if (users.length !== allMembers.length) {
            await connection.rollback();
            return res.status(400).json({
                message: 'One or more selected users do not exist.'
            });
        }

        // Create group
        const [groupResult] = await connection.query(
            'INSERT INTO Expense_Groups (group_name, created_by) VALUES (?, ?)',
            [group_name.trim(), creatorId]
        );

        const groupId = groupResult.insertId;

        // Add creator and selected members
        const memberValues = allMembers.map(userId => [
            groupId,
            userId
        ]);

        await connection.query(
            'INSERT INTO Group_Members (group_id, user_id) VALUES ?',
            [memberValues]
        );

        await connection.commit();

        res.status(201).json({
            message: 'Group created successfully.',
            group_id: groupId,
            group_name: group_name.trim(),
            members: allMembers
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('Create group error:', error);

        res.status(500).json({
            message: 'Failed to create group.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// GET ALL GROUPS
router.get('/', async (req, res) => {
    try {
        const [groups] = await db.query(
            'SELECT * FROM Expense_Groups ORDER BY group_id'
        );

        res.json(groups);

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to fetch groups.'
        });
    }
});

// GET GROUP BY ID
router.get('/:id', async (req, res) => {
    try {
        const [groups] = await db.query(
            'SELECT * FROM Expense_Groups WHERE group_id = ?',
            [req.params.id]
        );

        if (groups.length === 0) {
            return res.status(404).json({
                message: 'Group not found.'
            });
        }

        res.json(groups[0]);

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to fetch group.'
        });
    }
});

module.exports = router;
