import { Router } from 'express';
import {
  getCurrentUser,
  login,
  register,
} from '../controllers/auth-controller.js';
import requireAuth from '../middleware/require-auth.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.get('/me', requireAuth, getCurrentUser);

export default router;
