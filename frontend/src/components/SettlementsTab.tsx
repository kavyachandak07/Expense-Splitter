import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { formatPaise, rupeesToPaise } from '../lib/money';
import type { GroupDetailResponse, SettlementRecordResponse } from '../types/splitter';

interface SettlementsTabProps {
    groupId: string;
    members: GroupDetailResponse['members'];
    defaultFromUserId?: string;
    settlements: SettlementRecordResponse[];
    loading: boolean;
    setLoading: (v: boolean) => void;
    onError: (msg: string) => void;
    onNotice: (msg: string) => void;
    onRecordPayload: (payload: {
        fromUserId: string;
        toUserId: string;
        amountPaise: number;
    }) => Promise<void>;
    onMutated: () => Promise<void>;
}

export function SettlementsTab({
                                   groupId,
                                   members,
                                   defaultFromUserId,
                                   settlements,
                                   loading,
                                   setLoading,
                                   onError,
                                   onNotice,
                                   onRecordPayload,
                                   onMutated,
                               }: SettlementsTabProps) {
    const [fromUserId, setFromUserId] = useState(defaultFromUserId ?? members[0]?.userId ?? '');
    const [toUserId, setToUserId] = useState('');
    const [settleRupees, setSettleRupees] = useState('');

    useEffect(() => {
        const memberIds = members.map((m) => m.userId);
        setFromUserId(defaultFromUserId || memberIds[0] || '');
        const other = members.find((m) => m.userId !== defaultFromUserId);
        setToUserId(other?.userId || memberIds[0] || '');
    }, [groupId, members, defaultFromUserId]);

    async function handleRecordSettlement(e: React.FormEvent) {
        e.preventDefault();
        if (!fromUserId || !toUserId || fromUserId === toUserId) {
            onError('Pick two different members for a settlement.');
            return;
        }
        try {
            const amountPaise = rupeesToPaise(settleRupees);
            await onRecordPayload({ fromUserId, toUserId, amountPaise });
            setSettleRupees('');
        } catch (err) {
            onError(err instanceof Error ? err.message : 'Invalid amount');
        }
    }

    async function handleDeleteSettlement(settlementId: string) {
        if (!groupId) return;
        onError('');
        onNotice('');
        setLoading(true);
        try {
            await apiFetch<void>(`/groups/${groupId}/settlements/${settlementId}`, { method: 'DELETE' });
            await onMutated();
            onNotice('Settlement deleted.');
        } catch (err) {
            onError(err instanceof Error ? err.message : 'Could not delete settlement');
        } finally {
            setLoading(false);
        }
    }

    return (
        <>
            <form
                onSubmit={handleRecordSettlement}
                style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 14,
                    padding: 18,
                    display: 'flex',
                    gap: 10,
                    flexWrap: 'wrap',
                }}
            >
                <select
                    value={fromUserId}
                    onChange={(e) => setFromUserId(e.target.value)}
                    style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-light)' }}
                >
                    {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                            From: {m.name}
                        </option>
                    ))}
                </select>
                <select
                    value={toUserId}
                    onChange={(e) => setToUserId(e.target.value)}
                    style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-light)' }}
                >
                    {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                            To: {m.name}
                        </option>
                    ))}
                </select>
                <input
                    type="text"
                    required
                    value={settleRupees}
                    onChange={(e) => setSettleRupees(e.target.value)}
                    placeholder="Amount (₹)"
                    style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-light)' }}
                />
                <button
                    type="submit"
                    disabled={loading}
                    style={{
                        padding: '9px 16px',
                        borderRadius: 8,
                        border: 'none',
                        background: 'var(--blue-primary)',
                        color: '#fff',
                        fontWeight: 600,
                    }}
                >
                    Record settlement
                </button>
            </form>

            <div style={{ display: 'grid', gap: 10 }}>
                {settlements.map((s) => (
                    <div
                        key={s.settlementId}
                        style={{
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-light)',
                            borderRadius: 12,
                            padding: 16,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 12,
                        }}
                    >
                        <div>
                            <strong>{s.fromUserName}</strong> → <strong>{s.toUserName}</strong> ·{' '}
                            {formatPaise(s.amountPaise)}
                        </div>
                        <button
                            type="button"
                            onClick={() => handleDeleteSettlement(s.settlementId)}
                            style={{
                                padding: '6px 12px',
                                borderRadius: 8,
                                border: 'none',
                                background: 'var(--negative)',
                                color: '#fff',
                            }}
                        >
                            Delete
                        </button>
                    </div>
                ))}
            </div>
        </>
    );
}