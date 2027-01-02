import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import {
    getPendingSettlementsForUserController,
    getSettlementHistoryController,
} from "../controllers/settlement.controller.js";

const router = Router();

router.get(
    "/pending",
    authenticate,
    getPendingSettlementsForUserController,
);

router.get(
    "/:groupId/history",
    authenticate,
    getSettlementHistoryController,
);

export default router;