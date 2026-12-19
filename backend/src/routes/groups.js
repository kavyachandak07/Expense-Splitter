import { Router } from 'express';
import {
  addGroupMember,
  createGroup,
  getGroup,
  listGroupMembers,
  listGroups,
} from '../controllers/groups-controller.js';
import requireAuth from '../middleware/require-auth.js';

const router = Router();

router.use(requireAuth);
router.get('/', listGroups);
router.post('/', createGroup);
router.get('/:groupId', getGroup);
router.get('/:groupId/members', listGroupMembers);
router.post('/:groupId/members', addGroupMember);

export default router;
