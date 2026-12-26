const pool = require('../config/db');

// Validate positive MySQL INT IDs
const isValidId = (id) => {
    return (
        Number.isInteger(id) &&
        id > 0 &&
        id <= 2147483647
    );
};

// Validate positive monetary amounts in paise
const isValidAmount = (amount) => {
    return (
        Number.isSafeInteger(amount) &&
        amount > 0
    );
};

// Validate non-negative monetary amounts in paise
const isValidNonNegativeAmount = (amount) => {
    return (
        Number.isSafeInteger(amount) &&
        amount >= 0
    );
};

// Validate unique user IDs in an array of records
const hasUniqueUserIds = (records) => {
    const userIds = records.map(record => record.userId);

    return new Set(userIds).size === userIds.length;
};

// Create a new expense
const createExpense = async (req, res) => {
    const groupId = Number(req.params.groupId);

    const {
        description,
        totalAmount,
        splitType,
        payers,
        splits
    } = req.body;

    // Validate description
    if (
        typeof description !== 'string' ||
        !description.trim() ||
        description.trim().length > 255
    ) {
        return res.status(400).json({
            success: false,
            message: 'Description is required and must not exceed 255 characters'
        });
    }

    // Validate total amount
    if (!isValidAmount(totalAmount)) {
        return res.status(400).json({
            success: false,
            message: 'Total amount must be a positive safe integer in paise'
        });
    }

    // Validate split type
    if (!['equal', 'exact', 'percentage'].includes(splitType)) {
        return res.status(400).json({
            success: false,
            message: 'Split type must be equal, exact, or percentage'
        });
    }

    // Validate payers
    if (
        !Array.isArray(payers) ||
        payers.length === 0 ||
        !payers.every(payer =>
            payer &&
            isValidId(payer.userId) &&
            isValidAmount(payer.amountPaid)
        ) ||
        !hasUniqueUserIds(payers)
    ) {
        return res.status(400).json({
            success: false,
            message: 'Invalid payer details'
        });
    }

    // Validate splits
    if (
        !Array.isArray(splits) ||
        splits.length === 0 ||
        !splits.every(split =>
            split && isValidId(split.userId)
        ) ||
        !hasUniqueUserIds(splits)
    ) {
        return res.status(400).json({
            success: false,
            message: 'Invalid split details'
        });
    }

    // Validate payer amounts
    const totalPaid = payers.reduce(
        (sum, payer) => sum + payer.amountPaid,
        0
    );

    if (
        !Number.isSafeInteger(totalPaid) ||
        totalPaid !== totalAmount
    ) {
        return res.status(400).json({
            success: false,
            message: 'Sum of payer amounts must equal total amount'
        });
    }

    // Validate split amounts
    if (splitType === 'equal') {
        if (splits.some(split =>
            Object.hasOwn(split, 'amountOwed') ||
            Object.hasOwn(split, 'percentage')
        )) {
            return res.status(400).json({
                success: false,
                message: 'Equal splits must not contain individual amounts or percentages'
            });
        }
    }

    else if (splitType === 'exact') {
        if (!splits.every(split =>
            isValidNonNegativeAmount(split.amountOwed) &&
            !Object.hasOwn(split, 'percentage')
        )) {
            return res.status(400).json({
                success: false,
                message: 'Each exact split must have a valid amountOwed'
            });
        }

        const totalOwed = splits.reduce(
            (sum, split) => sum + split.amountOwed,
            0
        );

        if (
            !Number.isSafeInteger(totalOwed) ||
            totalOwed !== totalAmount
        ) {
            return res.status(400).json({
                success: false,
                message: 'Sum of split amounts must equal total amount'
            });
        }
    }

    else if (splitType === 'percentage') {
        // Validate individual percentages
        if (!splits.every(split => {
            if (
                typeof split.percentage !== 'number' ||
                !Number.isFinite(split.percentage) ||
                split.percentage < 0 ||
                split.percentage > 100 ||
                Object.hasOwn(split, 'amountOwed')
            ) {
                return false;
            }

            const percentageUnits = split.percentage * 100;

            return Math.abs(
                percentageUnits - Math.round(percentageUnits)
            ) < 0.000001;
        })) {
            return res.status(400).json({
                success: false,
                message: 'Each percentage must be between 0 and 100, with at most two decimal places'
            });
        }

        // Validate total percentage
        const totalPercentageUnits = splits.reduce(
            (sum, split) => sum + Math.round(split.percentage * 100),
            0
        );

        if (totalPercentageUnits !== 10000) {
            return res.status(400).json({
                success: false,
                message: 'Sum of percentages must equal 100'
            });
        }
    }

    // Ensure all payers and split participants are group members
    const participantIds = [
        ...payers.map(payer => payer.userId),
        ...splits.map(split => split.userId)
    ];

    const uniqueParticipantIds = [...new Set(participantIds)];

    const placeholders = uniqueParticipantIds.map(() => '?').join(', ');

    try {
        const [members] = await pool.execute(
            `SELECT user_id
             FROM group_members
             WHERE group_id = ?
             AND user_id IN (${placeholders})`,
            [groupId, ...uniqueParticipantIds]
        );

        if (members.length !== uniqueParticipantIds.length) {
            return res.status(400).json({
                success: false,
                message: 'All payers and split participants must belong to the group'
            });
        }

    } catch (error) {
        console.error('Participant validation error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to validate expense participants'
        });
    }

    // Calculate individual amounts owed
    let calculatedSplits = [];

    if (splitType === 'equal') {
        const baseAmount = Math.floor(totalAmount / splits.length);
        let remainder = totalAmount % splits.length;

        calculatedSplits = splits.map(split => {
            const amountOwed = baseAmount + (remainder > 0 ? 1 : 0);

            if (remainder > 0) {
                remainder--;
            }

            return {
                userId: split.userId,
                amountOwed
            };
        });
    }

    else if (splitType === 'exact') {
        calculatedSplits = splits.map(split => ({
            userId: split.userId,
            amountOwed: split.amountOwed
        }));
    }

    else if (splitType === 'percentage') {
        const totalAmountBigInt = BigInt(totalAmount);

        let allocatedAmount = 0;

        const allocations = splits.map((split, index) => {
            const percentageUnits = Math.round(
                split.percentage * 100
            );

            const numerator =
                totalAmountBigInt * BigInt(percentageUnits);

            const amountOwed = Number(numerator / 10000n);
            const remainder = numerator % 10000n;

            allocatedAmount += amountOwed;

            return {
                userId: split.userId,
                amountOwed,
                remainder,
                index
            };
        });

        // Distribute remaining paise to the largest remainders
        let remainingAmount = totalAmount - allocatedAmount;

        allocations.sort((a, b) => {
            if (a.remainder > b.remainder) return -1;
            if (a.remainder < b.remainder) return 1;

            return a.index - b.index;
        });

        for (let i = 0; i < remainingAmount; i++) {
            allocations[i].amountOwed++;
        }

        calculatedSplits = allocations
            .sort((a, b) => a.index - b.index)
            .map(split => ({
                userId: split.userId,
                amountOwed: split.amountOwed,
                percentage: splits[split.index].percentage
            }));
    }

    let connection;

    try {
        connection = await pool.getConnection();

        await connection.beginTransaction();

        // Insert expense
        const [expenseResult] = await connection.execute(
            `INSERT INTO expenses
                (group_id, description, total_amount, split_type)
             VALUES (?, ?, ?, ?)`,
            [
                groupId,
                description.trim(),
                totalAmount,
                splitType
            ]
        );

        const expenseId = expenseResult.insertId;

        // Insert payer records
        for (const payer of payers) {
            await connection.execute(
                `INSERT INTO expense_payers
                    (expense_id, user_id, amount_paid)
                 VALUES (?, ?, ?)`,
                [
                    expenseId,
                    payer.userId,
                    payer.amountPaid
                ]
            );
        }

        // Insert split records
        for (const split of calculatedSplits) {
            await connection.execute(
                `INSERT INTO expense_splits
                    (expense_id, user_id, amount_owed, percentage)
                 VALUES (?, ?, ?, ?)`,
                [
                    expenseId,
                    split.userId,
                    split.amountOwed,
                    split.percentage ?? null
                ]
            );
        }

        // Commit transaction
        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Expense created successfully',
            expense: {
                id: expenseId,
                groupId,
                description: description.trim(),
                totalAmount,
                splitType,
                payers,
                splits: calculatedSplits
            }
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('Create expense error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to create expense'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

// Get all expenses in a group
const getExpenses = async (req, res) => {
    const groupId = Number(req.params.groupId);

    try {
        // Fetch expenses
        const [expenses] = await pool.execute(
            `SELECT id, group_id, description, total_amount,
                    split_type, created_at
             FROM expenses
             WHERE group_id = ?
             ORDER BY created_at DESC`,
            [groupId]
        );

        if (expenses.length === 0) {
            return res.status(200).json({
                success: true,
                count: 0,
                expenses: []
            });
        }

        const expenseIds = expenses.map(expense => expense.id);
        const placeholders = expenseIds.map(() => '?').join(', ');

        // Fetch payer details
        const [payers] = await pool.execute(
            `SELECT ep.expense_id, ep.user_id, u.name,
                    ep.amount_paid
             FROM expense_payers ep
             JOIN users u ON ep.user_id = u.id
             WHERE ep.expense_id IN (${placeholders})`,
            expenseIds
        );

        // Fetch split details
        const [splits] = await pool.execute(
            `SELECT es.expense_id, es.user_id, u.name,
                    es.amount_owed, es.percentage
             FROM expense_splits es
             JOIN users u ON es.user_id = u.id
             WHERE es.expense_id IN (${placeholders})`,
            expenseIds
        );

        // Attach payers and splits to each expense
        const result = expenses.map(expense => ({
            id: expense.id,
            groupId: expense.group_id,
            description: expense.description,
            totalAmount: expense.total_amount,
            splitType: expense.split_type,
            createdAt: expense.created_at,

            payers: payers
                .filter(payer => Number(payer.expense_id) === Number(expense.id))
                .map(payer => ({
                    userId: payer.user_id,
                    name: payer.name,
                    amountPaid: payer.amount_paid
                })),

            splits: splits
                .filter(split => Number(split.expense_id) === Number(expense.id))
                .map(split => ({
                    userId: split.user_id,
                    name: split.name,
                    amountOwed: split.amount_owed,
                    percentage: split.percentage
                }))
        }));

        return res.status(200).json({
            success: true,
            count: result.length,
            expenses: result
        });

    } catch (error) {
        console.error('Get expenses error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve expenses'
        });
    }
};

// Get a single expense by ID
const getExpenseById = async (req, res) => {
    const groupId = Number(req.params.groupId);
    const expenseId = Number(req.params.expenseId);

    if (!isValidId(expenseId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid expense ID'
        });
    }

    try {
        // Fetch expense
        const [expenses] = await pool.execute(
            `SELECT id, group_id, description, total_amount,
                    split_type, created_at
             FROM expenses
             WHERE id = ? AND group_id = ?`,
            [expenseId, groupId]
        );

        if (expenses.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Expense not found'
            });
        }

        const expense = expenses[0];

        // Fetch payer details
        const [payers] = await pool.execute(
            `SELECT ep.user_id, u.name, ep.amount_paid
             FROM expense_payers ep
             JOIN users u ON ep.user_id = u.id
             WHERE ep.expense_id = ?`,
            [expenseId]
        );

        // Fetch split details
        const [splits] = await pool.execute(
            `SELECT es.user_id, u.name, es.amount_owed, es.percentage
             FROM expense_splits es
             JOIN users u ON es.user_id = u.id
             WHERE es.expense_id = ?`,
            [expenseId]
        );

        return res.status(200).json({
            success: true,
            expense: {
                id: expense.id,
                groupId: expense.group_id,
                description: expense.description,
                totalAmount: expense.total_amount,
                splitType: expense.split_type,
                createdAt: expense.created_at,

                payers: payers.map(payer => ({
                    userId: payer.user_id,
                    name: payer.name,
                    amountPaid: payer.amount_paid
                })),

                splits: splits.map(split => ({
                    userId: split.user_id,
                    name: split.name,
                    amountOwed: split.amount_owed,
                    percentage: split.percentage
                }))
            }
        });

    } catch (error) {
        console.error('Get expense error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve expense'
        });
    }
};

// Update an existing expense
const updateExpense = async (req, res) => {
    const groupId = Number(req.params.groupId);
    const expenseId = Number(req.params.expenseId);

    const {
        description,
        totalAmount,
        splitType,
        payers,
        splits
    } = req.body;

    // Validate expense ID
    if (!isValidId(expenseId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid expense ID'
        });
    }

    // Validate description
    if (
        typeof description !== 'string' ||
        !description.trim() ||
        description.trim().length > 255
    ) {
        return res.status(400).json({
            success: false,
            message: 'Description is required and must not exceed 255 characters'
        });
    }

    // Validate total amount
    if (!isValidAmount(totalAmount)) {
        return res.status(400).json({
            success: false,
            message: 'Total amount must be a positive safe integer in paise'
        });
    }

    // Validate split type
    if (!['equal', 'exact', 'percentage'].includes(splitType)) {
        return res.status(400).json({
            success: false,
            message: 'Split type must be equal, exact, or percentage'
        });
    }

    // Validate payers
    if (
        !Array.isArray(payers) ||
        payers.length === 0 ||
        !payers.every(payer =>
            payer &&
            isValidId(payer.userId) &&
            isValidAmount(payer.amountPaid)
        ) ||
        !hasUniqueUserIds(payers)
    ) {
        return res.status(400).json({
            success: false,
            message: 'Invalid payer details'
        });
    }

    // Validate splits
    if (
        !Array.isArray(splits) ||
        splits.length === 0 ||
        !splits.every(split =>
            split && isValidId(split.userId)
        ) ||
        !hasUniqueUserIds(splits)
    ) {
        return res.status(400).json({
            success: false,
            message: 'Invalid split details'
        });
    }

    // Validate payer amounts
    const totalPaid = payers.reduce(
        (sum, payer) => sum + payer.amountPaid,
        0
    );

    if (
        !Number.isSafeInteger(totalPaid) ||
        totalPaid !== totalAmount
    ) {
        return res.status(400).json({
            success: false,
            message: 'Sum of payer amounts must equal total amount'
        });
    }

    // Validate split amounts
    if (splitType === 'equal') {
        if (splits.some(split =>
            Object.hasOwn(split, 'amountOwed') ||
            Object.hasOwn(split, 'percentage')
        )) {
            return res.status(400).json({
                success: false,
                message: 'Equal splits must not contain individual amounts or percentages'
            });
        }
    }

    else if (splitType === 'exact') {
        if (!splits.every(split =>
            isValidNonNegativeAmount(split.amountOwed) &&
            !Object.hasOwn(split, 'percentage')
        )) {
            return res.status(400).json({
                success: false,
                message: 'Each exact split must have a valid amountOwed'
            });
        }

        const totalOwed = splits.reduce(
            (sum, split) => sum + split.amountOwed,
            0
        );

        if (
            !Number.isSafeInteger(totalOwed) ||
            totalOwed !== totalAmount
        ) {
            return res.status(400).json({
                success: false,
                message: 'Sum of split amounts must equal total amount'
            });
        }
    }

    else if (splitType === 'percentage') {
        if (!splits.every(split => {
            if (
                typeof split.percentage !== 'number' ||
                !Number.isFinite(split.percentage) ||
                split.percentage < 0 ||
                split.percentage > 100 ||
                Object.hasOwn(split, 'amountOwed')
            ) {
                return false;
            }

            const percentageUnits = split.percentage * 100;

            return Math.abs(
                percentageUnits - Math.round(percentageUnits)
            ) < 0.000001;
        })) {
            return res.status(400).json({
                success: false,
                message: 'Each percentage must be between 0 and 100, with at most two decimal places'
            });
        }

        const totalPercentageUnits = splits.reduce(
            (sum, split) => sum + Math.round(split.percentage * 100),
            0
        );

        if (totalPercentageUnits !== 10000) {
            return res.status(400).json({
                success: false,
                message: 'Sum of percentages must equal 100'
            });
        }
    }

    // Calculate individual amounts owed
    let calculatedSplits = [];

    if (splitType === 'equal') {
        const baseAmount = Math.floor(totalAmount / splits.length);
        let remainder = totalAmount % splits.length;

        calculatedSplits = splits.map(split => {
            const amountOwed = baseAmount + (remainder > 0 ? 1 : 0);

            if (remainder > 0) {
                remainder--;
            }

            return {
                userId: split.userId,
                amountOwed
            };
        });
    }

    else if (splitType === 'exact') {
        calculatedSplits = splits.map(split => ({
            userId: split.userId,
            amountOwed: split.amountOwed
        }));
    }

    else if (splitType === 'percentage') {
        const totalAmountBigInt = BigInt(totalAmount);

        let allocatedAmount = 0;

        const allocations = splits.map((split, index) => {
            const percentageUnits = Math.round(
                split.percentage * 100
            );

            const numerator =
                totalAmountBigInt * BigInt(percentageUnits);

            const amountOwed = Number(numerator / 10000n);
            const remainder = numerator % 10000n;

            allocatedAmount += amountOwed;

            return {
                userId: split.userId,
                amountOwed,
                remainder,
                index
            };
        });

        let remainingAmount = totalAmount - allocatedAmount;

        allocations.sort((a, b) => {
            if (a.remainder > b.remainder) return -1;
            if (a.remainder < b.remainder) return 1;

            return a.index - b.index;
        });

        for (let i = 0; i < remainingAmount; i++) {
            allocations[i].amountOwed++;
        }

        calculatedSplits = allocations
            .sort((a, b) => a.index - b.index)
            .map(split => ({
                userId: split.userId,
                amountOwed: split.amountOwed,
                percentage: splits[split.index].percentage
            }));
    }

    let connection;

    try {
        connection = await pool.getConnection();

        await connection.beginTransaction();

        // Verify that the expense exists in this group
        const [expenses] = await connection.execute(
            `SELECT id
             FROM expenses
             WHERE id = ? AND group_id = ?
             FOR UPDATE`,
            [expenseId, groupId]
        );

        if (expenses.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Expense not found'
            });
        }

        // Verify all participants belong to the group
        const participantIds = [
            ...payers.map(payer => payer.userId),
            ...splits.map(split => split.userId)
        ];

        const uniqueParticipantIds = [...new Set(participantIds)];

        const placeholders = uniqueParticipantIds
            .map(() => '?')
            .join(', ');

        const [members] = await connection.execute(
            `SELECT user_id
             FROM group_members
             WHERE group_id = ?
             AND user_id IN (${placeholders})`,
            [groupId, ...uniqueParticipantIds]
        );

        if (members.length !== uniqueParticipantIds.length) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'All payers and split participants must belong to the group'
            });
        }

        // Update expense details
        await connection.execute(
            `UPDATE expenses
             SET description = ?,
                 total_amount = ?,
                 split_type = ?
             WHERE id = ? AND group_id = ?`,
            [
                description.trim(),
                totalAmount,
                splitType,
                expenseId,
                groupId
            ]
        );

        // Remove existing payer records
        await connection.execute(
            'DELETE FROM expense_payers WHERE expense_id = ?',
            [expenseId]
        );

        // Remove existing split records
        await connection.execute(
            'DELETE FROM expense_splits WHERE expense_id = ?',
            [expenseId]
        );

        // Insert updated payer records
        for (const payer of payers) {
            await connection.execute(
                `INSERT INTO expense_payers
                    (expense_id, user_id, amount_paid)
                 VALUES (?, ?, ?)`,
                [
                    expenseId,
                    payer.userId,
                    payer.amountPaid
                ]
            );
        }

        // Insert updated split records
        for (const split of calculatedSplits) {
            await connection.execute(
                `INSERT INTO expense_splits
                    (expense_id, user_id, amount_owed, percentage)
                 VALUES (?, ?, ?, ?)`,
                [
                    expenseId,
                    split.userId,
                    split.amountOwed,
                    split.percentage ?? null
                ]
            );
        }

        await connection.commit();

        return res.status(200).json({
            success: true,
            message: 'Expense updated successfully',
            expense: {
                id: expenseId,
                groupId,
                description: description.trim(),
                totalAmount,
                splitType,
                payers,
                splits: calculatedSplits
            }
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('Update expense error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to update expense'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

const deleteExpense = async (req, res) => {
    const groupId = Number(req.params.groupId);
    const expenseId = Number(req.params.expenseId);

    if (!isValidId(expenseId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid expense ID'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [expenses] = await connection.execute(
            `SELECT id FROM expenses
             WHERE id = ? AND group_id = ?
             FOR UPDATE`,
            [expenseId, groupId]
        );

        if (expenses.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Expense not found'
            });
        }

        await connection.execute(
            'DELETE FROM expense_payers WHERE expense_id = ?',
            [expenseId]
        );

        await connection.execute(
            'DELETE FROM expense_splits WHERE expense_id = ?',
            [expenseId]
        );

        await connection.execute(
            'DELETE FROM expenses WHERE id = ? AND group_id = ?',
            [expenseId, groupId]
        );

        await connection.commit();

        return res.status(200).json({
            success: true,
            message: 'Expense deleted successfully'
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('Delete expense error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to delete expense'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

module.exports = {
    createExpense,
    getExpenses,
    getExpenseById,
    updateExpense,
    deleteExpense
};