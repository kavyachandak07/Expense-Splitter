const pool = require('../config/db');

const isValidId = (id) => {
    return (
        typeof id === 'string' &&
        /^[1-9]\d*$/.test(id) &&
        Number.isSafeInteger(Number(id)) &&
        Number(id) <= 2147483647
    );
};

const verifyGroupMembership = async (req, res, next) => {
    const groupId = req.params.groupId;
    const userId = req.user.userId;

    if (!isValidId(groupId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid group ID'
        });
    }

    try {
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

        req.group = groups[0];

        next();

    } catch (error) {
        console.error('Group membership verification error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to verify group membership'
        });
    }
};

module.exports = verifyGroupMembership;