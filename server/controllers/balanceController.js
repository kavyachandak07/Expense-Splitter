const pool = require('../config/db');

const getGroupBalances = async (req, res) => {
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
                    gm.user_id,
                    u.name,
                    0 AS total_paid,
                    0 AS total_owed,
                    0 AS settlements_paid,
                    0 AS settlements_received
                FROM group_members gm
                JOIN users u ON u.id = gm.user_id
                WHERE gm.group_id = ?

                UNION ALL

                SELECT
                    ep.user_id,
                    u.name,
                    ep.amount_paid,
                    0,
                    0,
                    0
                FROM expense_payers ep
                JOIN expenses e ON e.id = ep.expense_id
                JOIN users u ON u.id = ep.user_id
                WHERE e.group_id = ?

                UNION ALL

                SELECT
                    es.user_id,
                    u.name,
                    0,
                    es.amount_owed,
                    0,
                    0
                FROM expense_splits es
                JOIN expenses e ON e.id = es.expense_id
                JOIN users u ON u.id = es.user_id
                WHERE e.group_id = ?

                UNION ALL

                SELECT
                    s.paid_by AS user_id,
                    u.name,
                    0,
                    0,
                    s.amount,
                    0
                FROM settlements s
                JOIN users u ON u.id = s.paid_by
                WHERE s.group_id = ?

                UNION ALL

                SELECT
                    s.paid_to AS user_id,
                    u.name,
                    0,
                    0,
                    0,
                    s.amount
                FROM settlements s
                JOIN users u ON u.id = s.paid_to
                WHERE s.group_id = ?
            ) AS balance_entries
            GROUP BY user_id, name
            ORDER BY name ASC`,
            [groupId, groupId, groupId, groupId, groupId]
        );

        const result = balances.map((balance) => {
            const totalPaid = BigInt(balance.total_paid);
            const totalOwed = BigInt(balance.total_owed);
            const settlementsPaid = BigInt(balance.settlements_paid);
            const settlementsReceived = BigInt(
                balance.settlements_received
            );

            const netBalance =
                totalPaid -
                totalOwed +
                settlementsPaid -
                settlementsReceived;

            const amounts = [
                totalPaid,
                totalOwed,
                settlementsPaid,
                settlementsReceived,
                netBalance
            ];

            if (amounts.some(
                amount =>
                    amount > BigInt(Number.MAX_SAFE_INTEGER) ||
                    amount < BigInt(Number.MIN_SAFE_INTEGER)
            )) {
                throw new Error(
                    'Balance exceeds JavaScript safe integer range'
                );
            }

            return {
                userId: balance.user_id,
                name: balance.name,
                totalPaid: Number(totalPaid),
                totalOwed: Number(totalOwed),
                settlementsPaid: Number(settlementsPaid),
                settlementsReceived: Number(settlementsReceived),
                netBalance: Number(netBalance)
            };
        });

        return res.status(200).json({
            success: true,
            count: result.length,
            balances: result
        });

    } catch (error) {
        console.error('Get group balances error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve group balances'
        });
    }
};

module.exports = {
    getGroupBalances
};