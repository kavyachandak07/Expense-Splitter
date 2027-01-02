import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
    createExpenseController,
    getGroupExpensesController,
    getGroupBalancesController,
    updateExpenseController,
    archiveExpenseController,
    decideExpenseApprovalController,
} from "../controllers/expense.controller.js";
import { createExpenseSchema } from "../validators/expense.validator.js";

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
router.post(
    "/:groupId/expenses/:expenseId/approval",
    authenticate,
    decideExpenseApprovalController,
);

export default router;