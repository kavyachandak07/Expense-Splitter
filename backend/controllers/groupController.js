const GroupModel = require('../models/groupModel');
const UserModel = require('../models/userModel');

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

/**
 * POST /api/groups
 */
async function createGroup(req, res, next) {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const description =
      typeof req.body.description === 'string' ? req.body.description.trim() : '';

    if (!name || name.length < 2) {
      return res.status(400).json({ message: 'Group name must be at least 2 characters.' });
    }
    if (name.length > 120) {
      return res.status(400).json({ message: 'Group name cannot exceed 120 characters.' });
    }

    const group = await GroupModel.create({
      name,
      description: description || null,
      createdBy: req.user.id,
    });
    const members = await GroupModel.getMembers(group.id);

    return res.status(201).json({
      message: 'Group created successfully.',
      group: { ...group, my_role: 'ADMIN', member_count: members.length, members },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/groups
 */
async function listGroups(req, res, next) {
  try {
    const groups = await GroupModel.findAllForUser(req.user.id);
    return res.json({ groups });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/groups/:id
 */
async function getGroupById(req, res, next) {
  try {
    const groupId = parsePositiveInt(req.params.id);
    if (!groupId) {
      return res.status(400).json({ message: 'Invalid group ID.' });
    }

    const group = await GroupModel.findById(groupId);
    if (!group) {
      return res.status(404).json({ message: 'Group not found.' });
    }

    const membership = await GroupModel.getMembership(groupId, req.user.id);
    if (!membership) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }

    const members = await GroupModel.getMembers(groupId);
    return res.json({
      group: {
        ...group,
        my_role: membership.role,
        members,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/groups/:id/members
 * Body: { email: string }
 */
async function addMember(req, res, next) {
  try {
    const groupId = parsePositiveInt(req.params.id);
    if (!groupId) {
      return res.status(400).json({ message: 'Invalid group ID.' });
    }

    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email) {
      return res.status(400).json({ message: 'Member email is required.' });
    }

    const group = await GroupModel.findById(groupId);
    if (!group) {
      return res.status(404).json({ message: 'Group not found.' });
    }

    const requesterMembership = await GroupModel.getMembership(groupId, req.user.id);
    if (!requesterMembership) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }

    const targetUser = await UserModel.findByEmail(email);
    if (!targetUser) {
      return res.status(404).json({ message: 'No registered user found with that email.' });
    }

    const existingMembership = await GroupModel.getMembership(groupId, targetUser.id);
    if (existingMembership) {
      return res.status(409).json({ message: 'User is already a member of this group.' });
    }

    const members = await GroupModel.addMember(groupId, targetUser.id, 'MEMBER');
    return res.status(201).json({
      message: `${targetUser.name} added to the group.`,
      members,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * DELETE /api/groups/:id/members/:userId
 */
async function removeMember(req, res, next) {
  try {
    const groupId = parsePositiveInt(req.params.id);
    const targetUserId = parsePositiveInt(req.params.userId);
    if (!groupId || !targetUserId) {
      return res.status(400).json({ message: 'Invalid group ID or user ID.' });
    }

    const group = await GroupModel.findById(groupId);
    if (!group) {
      return res.status(404).json({ message: 'Group not found.' });
    }

    const requesterMembership = await GroupModel.getMembership(groupId, req.user.id);
    if (!requesterMembership) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }

    const isSelfRemoval = req.user.id === targetUserId;
    if (!isSelfRemoval && requesterMembership.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Only group admins can remove other members.' });
    }

    const targetMembership = await GroupModel.getMembership(groupId, targetUserId);
    if (!targetMembership) {
      return res.status(404).json({ message: 'Target user is not a member of this group.' });
    }

    // Prevent removing the last admin while other members still remain.
    const currentMembers = await GroupModel.getMembers(groupId);
    const remainingAdmins = currentMembers.filter(
      (m) => m.role === 'ADMIN' && m.id !== targetUserId
    );
    if (targetMembership.role === 'ADMIN' && currentMembers.length > 1 && remainingAdmins.length === 0) {
      return res.status(400).json({
        message: 'Cannot remove the last admin while other members remain in the group.',
      });
    }

    await GroupModel.removeMember(groupId, targetUserId);
    const members = await GroupModel.getMembers(groupId);

    return res.json({
      message: isSelfRemoval ? 'You left the group.' : 'Member removed from the group.',
      members,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createGroup,
  listGroups,
  getGroupById,
  addMember,
  removeMember,
};
