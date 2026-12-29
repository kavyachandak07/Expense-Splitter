import { formatPaise } from '../lib/money';
import type {
    GroupDetailResponse,
    MemberBalanceReport,
    SettlementPlanResponse,
} from '../types/splitter';

interface BalancesTabProps {
    balances: MemberBalanceReport[];
    plan: SettlementPlanResponse | null;
    members: GroupDetailResponse['members'];
    currentUserId?: string;
    isAdmin: boolean;
    loading: boolean;
    onRecordSettlement: (payload: {
        fromUserId: string;
        toUserId: string;
        amountPaise: number;
    }) => Promise<void>;
}

export function BalancesTab({
                                balances,
                                plan,
                                members,
                                currentUserId,
                                isAdmin,
                                loading,
                                onRecordSettlement,
                            }: BalancesTabProps) {
    const memberById = new Map(members.map((m) => [m.userId, m]));

    const visibleTransfers = plan
        ? isAdmin
            ? plan.transfers
            : plan.transfers.filter(
                (t) => t.fromUserId === currentUserId || t.toUserId === currentUserId
            )
        : [];

    return (
        <>
            <div style={{ display: 'grid', gap: 12 }}>
                {balances.map((m) => (
                    <div
                        key={m.userID}
                        style={{
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-light)',
                            borderLeft: '4px solid var(--blue-primary)',
                            borderRadius: 12,
                            padding: 18,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 12,
                        }}
                    >
                        <div>
                            <div style={{ fontWeight: 700, fontSize: 16 }}>{m.username}</div>
                            <div style={{ fontSize: 13, color: 'var(--blue-muted)', marginTop: 4 }}>
                                Paid {formatPaise(m.paidPaise)} · Owed {formatPaise(m.owedPaise)}
                            </div>
                            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <span
                    style={{
                        fontSize: 12,
                        background: 'var(--bg-subtle)',
                        color: 'var(--blue-hover)',
                        padding: '3px 8px',
                        borderRadius: 999,
                    }}
                >
                  Sent {formatPaise(m.settlementPaidPaise ?? 0)}
                </span>
                                <span
                                    style={{
                                        fontSize: 12,
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--blue-hover)',
                                        padding: '3px 8px',
                                        borderRadius: 999,
                                    }}
                                >
                  Received {formatPaise(m.settlementReceivedPaise ?? 0)}
                </span>
                            </div>
                        </div>
                        <div
                            style={{
                                fontSize: 20,
                                fontWeight: 700,
                                color:
                                    m.netBalancePaise > 0
                                        ? 'var(--positive)'
                                        : m.netBalancePaise < 0
                                            ? 'var(--negative)'
                                            : 'var(--blue-deep)',
                            }}
                        >
                            {m.netBalancePaise > 0 ? '+' : ''}
                            {formatPaise(m.netBalancePaise)}
                        </div>
                    </div>
                ))}
            </div>

            {plan && (
                <div
                    style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 14,
                        padding: 18,
                    }}
                >
                    <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>
                        Suggested settlements ({visibleTransfers.length})
                    </h3>
                    {visibleTransfers.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--blue-muted)' }}>
                            {isAdmin ? 'All settled up.' : 'No settlements involving you.'}
                        </p>
                    ) : (
                        <div style={{ display: 'grid', gap: 10 }}>
                            {visibleTransfers.map((t, idx) => {
                                const receiverUpi = memberById.get(t.toUserId)?.upiId;
                                const canRecord = isAdmin || t.fromUserId === currentUserId;

                                return (
                                    <div
                                        key={`${t.fromUserId}-${t.toUserId}-${idx}`}
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            padding: 12,
                                            borderRadius: 10,
                                            background: 'var(--bg-subtle)',
                                            gap: 12,
                                            flexWrap: 'wrap',
                                        }}
                                    >
                                        <div>
                                            <strong>{t.fromUserName}</strong> pays <strong>{t.toUserName}</strong> ·{' '}
                                            <strong>{formatPaise(t.amountPaise)}</strong>
                                            {receiverUpi && (
                                                <div style={{ fontSize: 12, color: 'var(--blue-muted)' }}>
                                                    UPI: {receiverUpi}
                                                </div>
                                            )}
                                        </div>
                                        {canRecord && (
                                            <button
                                                type="button"
                                                disabled={loading}
                                                onClick={() =>
                                                    onRecordSettlement({
                                                        fromUserId: t.fromUserId,
                                                        toUserId: t.toUserId,
                                                        amountPaise: t.amountPaise,
                                                    })
                                                }
                                                style={{
                                                    padding: '7px 12px',
                                                    borderRadius: 8,
                                                    border: 'none',
                                                    background: 'var(--blue-primary)',
                                                    color: '#fff',
                                                    fontWeight: 600,
                                                }}
                                            >
                                                Record
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </>
    );
}