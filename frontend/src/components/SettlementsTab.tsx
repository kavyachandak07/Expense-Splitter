import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { formatPaise, rupeesToPaise } from '../lib/money';
import type { GroupDetailResponse, SettlementRecordResponse } from '../types/splitter';

interface SettlementsTabProps {
    groupId: string;
    members: GroupDetailResponse['members'];
    defaultFromUserId?: string;
    currentUserId?: string;
    isAdmin: boolean;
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
                                   currentUserId,
                                   isAdmin,
                                   settlements,
                                   loading,
                                   setLoading,
                                   onError,
                                   onNotice,
                                   onRecordPayload,
                                   onMutated,
                               }: SettlementsTabProps) {
    const [fromUserId, setFromUserId] = useState(
        isAdmin ? defaultFromUserId ?? members[0]?.userId ?? '' : currentUserId ?? ''
    );
    const [toUserId, setToUserId] = useState('');
    const [settleRupees, setSettleRupees] = useState('');

    const currentSenderName =
        members.find((m) => m.userId === (isAdmin ? fromUserId : currentUserId))?.name ?? 'You';

    useEffect(() => {
        const memberIds = members.map((m) => m.userId);
        const fallbackFrom = isAdmin ? defaultFromUserId || memberIds[0] || '' : currentUserId || '';
        setFromUserId(fallbackFrom);
        const other = members.find((m) => m.userId !== fallbackFrom);
        setToUserId(other?.userId || memberIds[0] || '');
    }, [groupId, members, defaultFromUserId, currentUserId, isAdmin]);

    async function handleRecordSettlement(e: React.FormEvent) {
        e.preventDefault();
        const effectiveFromUserId = isAdmin ? fromUserId : currentUserId ?? '';
        if (!isAdmin && effectiveFromUserId !== currentUserId) {
            onError('Only a group admin can record a settlement paid by another member.');
            return;
        }
        if (!effectiveFromUserId || !toUserId || effectiveFromUserId === toUserId) {
            onError('Pick two different members for a settlement.');
            return;
        }
        try {
            const amountPaise = rupeesToPaise(settleRupees);
            if (amountPaise <= 0) {
                onError('Enter an amount greater than ₹0.');
                return;
            }
            await onRecordPayload({ fromUserId: effectiveFromUserId, toUserId, amountPaise });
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
                {isAdmin ? (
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
                ) : (
                    <div
                        style={{
                            padding: 9,
                            borderRadius: 8,
                            border: '1px solid var(--border-light)',
                            background: 'var(--bg-subtle)',
                            color: 'var(--blue-deep)',
                            fontSize: 13,
                            display: 'flex',
                            alignItems: 'center',
                        }}
                    >
                        From: {currentSenderName}
                    </div>
                )}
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
                {settlements.map((s) => {
                    const canDelete = isAdmin || s.fromUserId === currentUserId;
                    return (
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
                            {canDelete && (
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
                            )}
                        </div>
                    );
                })}
            </div>
        </>
    );
}