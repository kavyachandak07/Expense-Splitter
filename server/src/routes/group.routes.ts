import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createGroupController,
  getUserGroupsController,
  getGroupByIdController,
  addGroupMemberController,
} from "../controllers/group.controller.js";
import {
  createGroupSchema,
  addGroupMemberSchema,
} from "../validators/group.validator.js";

const router = Router();

router.post(
  "/",
  authenticate,
  validate(createGroupSchema),
  createGroupController,
);

router.get("/", authenticate, getUserGroupsController);

router.get("/:groupId", authenticate, getGroupByIdController);

router.post(
  "/:groupId/members",
  authenticate,
  validate(addGroupMemberSchema),
  addGroupMemberController,
);
export default router;