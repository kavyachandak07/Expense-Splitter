import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
    createGroupController,
    getUserGroupsController,
    getGroupByIdController,
    addGroupMemberController,
    leaveGroupController,
} from "../controllers/group.controller.js";
import {
    createGroupSchema,
    addGroupMemberSchema,
} from "../validators/group.validator.js";
import {
    getSettlementSuggestionsController,
    createSettlementController,
    getPendingSettlementsController,
    decideSettlementController,
} from "../controllers/settlement.controller.js";

import {
    createSettlementSchema,
    decideSettlementSchema,
} from "../validators/settlement.validator.js";
const router = Router();

router.post(
    "/",
    authenticate,
    validate(createGroupSchema),
    createGroupController,
);

router.get("/", authenticate, getUserGroupsController);

router.get("/:groupId", authenticate, getGroupByIdController);

router.delete(
    "/:groupId/leave",
    authenticate,
    leaveGroupController,
);

router.post(
    "/:groupId/members",
    authenticate,
    validate(addGroupMemberSchema),
    addGroupMemberController,
);

router.get(
    "/:groupId/settlements/suggestions",
    authenticate,
    getSettlementSuggestionsController,
);

router.get(
    "/:groupId/settlements/pending",
    authenticate,
    getPendingSettlementsController,
);

router.patch(
    "/:groupId/settlements/:settlementId/decision",
    authenticate,
    validate(decideSettlementSchema),
    decideSettlementController,
);

router.post(
    "/:groupId/settlements",
    authenticate,
    validate(createSettlementSchema),
    createSettlementController,
);
export default router;