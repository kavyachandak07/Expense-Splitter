import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createExpenseController,
  getGroupExpensesController,
  getGroupBalancesController,
  getSettlementSuggestionsController,
  createSettlementController,
  updateExpenseController,
  archiveExpenseController,
} from "../controllers/expense.controller.js";
import { createExpenseSchema } from "../validators/expense.validator.js";
import { createSettlementSchema } from "../validators/settlement.validator.js";

const router = Router();

router.get(
  "/:groupId/expenses",
  authenticate,
  getGroupExpensesController,
);
router.get(
  "/:groupId/balances",
  authenticate,
  getGroupBalancesController,
);
router.post(
  "/:groupId/expenses",
  authenticate,
  validate(createExpenseSchema),
  createExpenseController,
);
router.put(
  "/:groupId/expenses/:expenseId",
  authenticate,
  validate(createExpenseSchema),
  updateExpenseController,
);
router.delete(
  "/:groupId/expenses/:expenseId",
  authenticate,
  archiveExpenseController,
);
router.get(
  "/:groupId/settlements/suggestions",
  authenticate,
  getSettlementSuggestionsController,
);
router.post(
  "/:groupId/settlements",
  authenticate,
  validate(createSettlementSchema),
  createSettlementController,
);

export default router;