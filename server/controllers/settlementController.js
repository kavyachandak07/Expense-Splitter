const pool = require('../config/db');

const getSettlementPlan = async (req, res) => {
    const groupId = req.params.groupId;

    try {
        const [balances] = await pool.execute(
            `SELECT
                user_id,
                name,
                SUM(total_paid) AS total_paid,
                SUM(total_owed) AS total_owed,
                SUM(settlements_paid) AS settlements_paid,
                SUM(settlements_received) AS settlements_received
            FROM (
                SELECT
                    gm.user_id, u.name,
                    0 AS total_paid, 0 AS total_owed,
                    0 AS settlements_paid, 0 AS settlements_received
                FROM group_members gm
                JOIN users u ON u.id = gm.user_id
                WHERE gm.group_id = ?

                UNION ALL

                SELECT
                    ep.user_id, u.name,
                    ep.amount_paid, 0, 0, 0
                FROM expense_payers ep
                JOIN expenses e ON e.id = ep.expense_id
                JOIN users u ON u.id = ep.user_id
                WHERE e.group_id = ?

                UNION ALL

                SELECT
                    es.user_id, u.name,
                    0, es.amount_owed, 0, 0
                FROM expense_splits es
                JOIN expenses e ON e.id = es.expense_id
                JOIN users u ON u.id = es.user_id
                WHERE e.group_id = ?

                UNION ALL

                SELECT
                    s.paid_by, u.name,
                    0, 0, s.amount, 0
                FROM settlements s
                JOIN users u ON u.id = s.paid_by
                WHERE s.group_id = ?

                UNION ALL

                SELECT
                    s.paid_to, u.name,
                    0, 0, 0, s.amount
                FROM settlements s
                JOIN users u ON u.id = s.paid_to
                WHERE s.group_id = ?
            ) AS balance_entries
            GROUP BY user_id, name`,
            [groupId, groupId, groupId, groupId, groupId]
        );

        const debtors = [];
        const creditors = [];

        for (const balance of balances) {
            const netBalance =
                BigInt(balance.total_paid) -
                BigInt(balance.total_owed) +
                BigInt(balance.settlements_paid) -
                BigInt(balance.settlements_received);

            if (netBalance < 0n) {
                debtors.push({
                    userId: balance.user_id,
                    name: balance.name,
                    amount: -netBalance
                });
            } else if (netBalance > 0n) {
                creditors.push({
                    userId: balance.user_id,
                    name: balance.name,
                    amount: netBalance
                });
            }
        }

        const settlementPlan = [];
        let debtorIndex = 0;
        let creditorIndex = 0;

        while (
            debtorIndex < debtors.length &&
            creditorIndex < creditors.length
        ) {
            const debtor = debtors[debtorIndex];
            const creditor = creditors[creditorIndex];

            const amount =
                debtor.amount < creditor.amount
                    ? debtor.amount
                    : creditor.amount;

            if (amount > BigInt(Number.MAX_SAFE_INTEGER)) {
                throw new Error('Settlement amount exceeds JavaScript safe integer range');
            }
            
            settlementPlan.push({
                paidBy: debtor.userId,
                payerName: debtor.name,
                paidTo: creditor.userId,
                receiverName: creditor.name,
                amount: Number(amount)
            });

            debtor.amount -= amount;
            creditor.amount -= amount;

            if (debtor.amount === 0n) {
                debtorIndex++;
            }

            if (creditor.amount === 0n) {
                creditorIndex++;
            }
        }

        return res.status(200).json({
            success: true,
            transactionCount: settlementPlan.length,
            settlementPlan
        });

    } catch (error) {
        console.error('Get settlement plan error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to generate settlement plan'
        });
    }
};

const recordSettlement = async (req, res) => {
    const groupId = Number(req.params.groupId);
    const { paidBy, paidTo, amount } = req.body;

    if (
        !Number.isInteger(paidBy) ||
        paidBy <= 0 ||
        paidBy > 2147483647 ||
        !Number.isInteger(paidTo) ||
        paidTo <= 0 ||
        paidTo > 2147483647
    ) {
        return res.status(400).json({
            success: false,
            message: 'Invalid payer or receiver ID'
        });
    }

    if (paidBy === paidTo) {
        return res.status(400).json({
            success: false,
            message: 'Payer and receiver cannot be the same'
        });
    }

    if (
        !Number.isSafeInteger(amount) ||
        amount <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: 'Amount must be a positive safe integer in paise'
        });
    }

    if (req.user.userId !== paidBy) {
        return res.status(403).json({
            success: false,
            message: 'Only the payer can record this settlement'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();

        await connection.beginTransaction();

        // Lock the group row to serialize settlement recordings.
        const [groups] = await connection.execute(
            'SELECT id FROM expense_groups WHERE id = ? FOR UPDATE',
            [groupId]
        );

        if (groups.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Group not found'
            });
        }

        // Calculate current balances for all participants.
        const [balances] = await connection.execute(
            `SELECT
                user_id,
                name,
                SUM(total_paid) AS total_paid,
                SUM(total_owed) AS total_owed,
                SUM(settlements_paid) AS settlements_paid,
                SUM(settlements_received) AS settlements_received
            FROM (
                SELECT
                    gm.user_id, u.name,
                    0 AS total_paid, 0 AS total_owed,
                    0 AS settlements_paid, 0 AS settlements_received
                FROM group_members gm
                JOIN users u ON u.id = gm.user_id
                WHERE gm.group_id = ?

                UNION ALL

                SELECT
                    ep.user_id, u.name,
                    ep.amount_paid, 0, 0, 0
                FROM expense_payers ep
                JOIN expenses e ON e.id = ep.expense_id
                JOIN users u ON u.id = ep.user_id
                WHERE e.group_id = ?

                UNION ALL

                SELECT
                    es.user_id, u.name,
                    0, es.amount_owed, 0, 0
                FROM expense_splits es
                JOIN expenses e ON e.id = es.expense_id
                JOIN users u ON u.id = es.user_id
                WHERE e.group_id = ?

                UNION ALL

                SELECT
                    s.paid_by, u.name,
                    0, 0, s.amount, 0
                FROM settlements s
                JOIN users u ON u.id = s.paid_by
                WHERE s.group_id = ?

                UNION ALL

                SELECT
                    s.paid_to, u.name,
                    0, 0, 0, s.amount
                FROM settlements s
                JOIN users u ON u.id = s.paid_to
                WHERE s.group_id = ?
            ) AS balance_entries
            GROUP BY user_id, name`,
            [groupId, groupId, groupId, groupId, groupId]
        );

        const payerBalance = balances.find(
            balance => Number(balance.user_id) === paidBy
        );

        const receiverBalance = balances.find(
            balance => Number(balance.user_id) === paidTo
        );

        if (!payerBalance || !receiverBalance) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Payer and receiver must have a transaction history or membership in this group'
            });
        }

        const calculateNetBalance = (balance) => {
            return (
                BigInt(balance.total_paid) -
                BigInt(balance.total_owed) +
                BigInt(balance.settlements_paid) -
                BigInt(balance.settlements_received)
            );
        };

        const payerNetBalance = calculateNetBalance(payerBalance);
        const receiverNetBalance = calculateNetBalance(receiverBalance);

        if (payerNetBalance >= 0n) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Payer does not have an outstanding debt'
            });
        }

        if (receiverNetBalance <= 0n) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Receiver is not owed any money'
            });
        }

        const payerDebt = -payerNetBalance;

        if (
            BigInt(amount) > payerDebt ||
            BigInt(amount) > receiverNetBalance
        ) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Settlement amount exceeds the outstanding balance'
            });
        }

        // Record the settlement.
        const [result] = await connection.execute(
            `INSERT INTO settlements
                (group_id, paid_by, paid_to, amount)
             VALUES (?, ?, ?, ?)`,
            [groupId, paidBy, paidTo, amount]
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Settlement recorded successfully',
            settlement: {
                id: result.insertId,
                groupId,
                paidBy,
                paidTo,
                amount
            }
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('Record settlement error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to record settlement'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

module.exports = {
    getSettlementPlan,
    recordSettlement
};