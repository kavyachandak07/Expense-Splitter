
import { Router } from "express";
import { validate } from "../middleware/validate.middleware.js";
import {
  register,
  verifyEmailController,
  login,
} from "../controllers/auth.controller.js";
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
} from "../validators/auth.validator.js";

const router = Router();

router.post("/register", validate(registerSchema), register);

router.post(
  "/verify-email",
  validate(verifyEmailSchema),
  verifyEmailController,
);

router.post("/login", validate(loginSchema), login);

export default router;
