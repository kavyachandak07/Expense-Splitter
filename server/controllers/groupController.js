const pool = require('../config/db');

// Validate positive MySQL INT IDs
const isValidId = (id) => {
    return (
        typeof id === 'string' &&
        /^[1-9]\d*$/.test(id) &&
        Number.isSafeInteger(Number(id)) &&
        Number(id) <= 2147483647
    );
};

// Create a new group
const createGroup = async (req, res) => {
    const { name } = req.body;
    const userId = req.user.userId;

    // Validate group name
    if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({
            success: false,
            message: 'Group name is required'
        });
    }

    const normalizedName = name.trim();

    if (normalizedName.length > 100) {
        return res.status(400).json({
            success: false,
            message: 'Group name must not exceed 100 characters'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();

        await connection.beginTransaction();

        // Create the group
        const [groupResult] = await connection.execute(
            'INSERT INTO expense_groups (name, created_by) VALUES (?, ?)',
            [normalizedName, userId]
        );

        const groupId = groupResult.insertId;

        // Automatically add the creator as a group member
        await connection.execute(
            'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
            [groupId, userId]
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Group created successfully',
            group: {
                id: groupId,
                name: normalizedName,
                created_by: userId
            }
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('Group creation error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to create group'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

// Get all groups belonging to the authenticated user
const getGroups = async (req, res) => {
    const userId = req.user.userId;

    try {
        const [groups] = await pool.execute(
            `SELECT 
                eg.id,
                eg.name,
                eg.created_by,
                eg.created_at
            FROM expense_groups eg
            INNER JOIN group_members gm
                ON eg.id = gm.group_id
            WHERE gm.user_id = ?
            ORDER BY eg.created_at DESC`,
            [userId]
        );

        return res.status(200).json({
            success: true,
            count: groups.length,
            groups
        });

    } catch (error) {
        console.error('Fetch groups error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to fetch groups'
        });
    }
};

// Get details of a specific group
const getGroupById = async (req, res) => {
    const userId = req.user.userId;
    const groupId = req.params.groupId;

    if (!isValidId(groupId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid group ID'
        });
    }

    try {
        // Fetch group information
        const [groups] = await pool.execute(
            `SELECT
                eg.id,
                eg.name,
                eg.created_by,
                eg.created_at,
                u.name AS creator_name
            FROM expense_groups eg
            INNER JOIN users u ON eg.created_by = u.id
            WHERE eg.id = ?`,
            [groupId]
        );

        if (groups.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Group not found'
            });
        }

        // Check whether the requesting user belongs to the group
        const [membership] = await pool.execute(
            'SELECT id FROM group_members WHERE group_id = ? AND user_id = ?',
            [groupId, userId]
        );

        if (membership.length === 0) {
            return res.status(403).json({
                success: false,
                message: 'You are not a member of this group'
            });
        }

        // Fetch group members
        const [members] = await pool.execute(
            `SELECT
                u.id,
                u.name,
                u.email,
                gm.joined_at
            FROM group_members gm
            INNER JOIN users u ON gm.user_id = u.id
            WHERE gm.group_id = ?
            ORDER BY gm.joined_at ASC`,
            [groupId]
        );

        return res.status(200).json({
            success: true,
            group: groups[0],
            members
        });

    } catch (error) {
        console.error('Fetch group details error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to fetch group details'
        });
    }
};

// Add a member to a group
const addGroupMember = async (req, res) => {
    const userId = req.user.userId;
    const groupId = req.params.groupId;
    const { email } = req.body;

    if (!isValidId(groupId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid group ID'
        });
    }

    // Validate email
    if (typeof email !== 'string' || !email.trim()) {
        return res.status(400).json({
            success: false,
            message: 'Valid email is required'
        });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(normalizedEmail) || normalizedEmail.length > 255) {
        return res.status(400).json({
            success: false,
            message: 'Invalid email format'
        });
    }

    try {
        // Check whether the group exists and the requester is its creator
        const [groups] = await pool.execute(
            'SELECT id, created_by FROM expense_groups WHERE id = ?',
            [groupId]
        );

        if (groups.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Group not found'
            });
        }

        if (groups[0].created_by !== userId) {
            return res.status(403).json({
                success: false,
                message: 'Only the group creator can add members'
            });
        }

        // Find the user by email
        const [users] = await pool.execute(
            'SELECT id, name, email FROM users WHERE email = ?',
            [normalizedEmail]
        );

        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'User with this email does not exist'
            });
        }

        const newMember = users[0];

        // Check whether the user is already a member
        const [existingMembership] = await pool.execute(
            'SELECT id FROM group_members WHERE group_id = ? AND user_id = ?',
            [groupId, newMember.id]
        );

        if (existingMembership.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'User is already a member of this group'
            });
        }

        // Add the user to the group
        await pool.execute(
            'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
            [groupId, newMember.id]
        );

        return res.status(201).json({
            success: true,
            message: 'Member added successfully',
            member: newMember
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'User is already a member of this group'
            });
        }

        console.error('Add group member error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to add member'
        });
    }
};

// Remove a member from a group
const removeGroupMember = async (req, res) => {
    const requesterId = req.user.userId;
    const groupId = req.params.groupId;
    const memberId = req.params.userId;

    if (!isValidId(groupId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid group ID'
        });
    }

    if (!isValidId(memberId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid member ID'
        });
    }

    try {
        // Check whether the group exists
        const [groups] = await pool.execute(
            'SELECT id, created_by FROM expense_groups WHERE id = ?',
            [groupId]
        );

        if (groups.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Group not found'
            });
        }

        // Only the creator can remove members
        if (groups[0].created_by !== requesterId) {
            return res.status(403).json({
                success: false,
                message: 'Only the group creator can remove members'
            });
        }

        // Prevent the creator from removing themselves
        if (Number(memberId) === requesterId) {
            return res.status(400).json({
                success: false,
                message: 'Group creator cannot remove themselves'
            });
        }

        // Check whether the user is a member
        const [membership] = await pool.execute(
            'SELECT id FROM group_members WHERE group_id = ? AND user_id = ?',
            [groupId, memberId]
        );

        if (membership.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'User is not a member of this group'
            });
        }

        // Remove the membership
        await pool.execute(
            'DELETE FROM group_members WHERE group_id = ? AND user_id = ?',
            [groupId, memberId]
        );

        return res.status(200).json({
            success: true,
            message: 'Member removed successfully'
        });

    } catch (error) {
        console.error('Remove group member error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to remove member'
        });
    }
};

module.exports = {
    createGroup,
    getGroups,
    getGroupById,
    addGroupMember,
    removeGroupMember
};