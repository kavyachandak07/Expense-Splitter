import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { formatPaise, rupeesToPaise } from '../lib/money';
import type {
    CreateExpenseRequest,
    CreateExpenseResponse,
    GroupDetailResponse,
    SplitItemRequest,
    SplitType,
} from '../types/splitter';

interface ExpensesTabProps {
    groupId: string;
    members: GroupDetailResponse['members'];
    defaultPayerId?: string;
    currentUserId?: string;
    isAdmin: boolean;
    expenses: CreateExpenseResponse[];
    loading: boolean;
    setLoading: (v: boolean) => void;
    onError: (msg: string) => void;
    onNotice: (msg: string) => void;
    onMutated: () => Promise<void>;
}

export function ExpensesTab({
                                groupId,
                                members,
                                defaultPayerId,
                                currentUserId,
                                isAdmin,
                                expenses,
                                loading,
                                setLoading,
                                onError,
                                onNotice,
                                onMutated,
                            }: ExpensesTabProps) {
    const payerOptions = isAdmin
        ? members
        : members.filter((m) => m.userId === currentUserId);

    const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
    const [expenseDesc, setExpenseDesc] = useState('');
    const [expenseRupees, setExpenseRupees] = useState('');
    const [paidByUserid, setPaidByUserid] = useState(
        isAdmin ? defaultPayerId ?? members[0]?.userId ?? '' : currentUserId ?? ''
    );
    const currentPayerName =
        members.find((m) => m.userId === paidByUserid)?.name ??
        payerOptions[0]?.name ??
        'You';
    const [splittype, setSplittype] = useState<SplitType>('EQUAL');
    const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(
        members.map((m) => m.userId)
    );
    const [exactRupeesByUser, setExactRupeesByUser] = useState<Record<string, string>>({});
    const [percentByUser, setPercentByUser] = useState<Record<string, string>>({});

    useEffect(() => {
        const ids = members.map((m) => m.userId);
        setEditingExpenseId(null);
        setSelectedMemberIds(ids);
        const fallbackPayer = isAdmin ? defaultPayerId || ids[0] || '' : currentUserId || '';
        setPaidByUserid(fallbackPayer);
        setExactRupeesByUser({});
        setPercentByUser({});
    }, [groupId, members, defaultPayerId, currentUserId, isAdmin]);

    function toggleMemberSplit(userId: string) {
        setSelectedMemberIds((prev) =>
            prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
        );
    }

    function startEditExpense(exp: CreateExpenseResponse) {
        if (!isAdmin && exp.paidByUserid !== currentUserId) {
            onError('Only the payer or a group admin can edit this expense.');
            return;
        }
        setEditingExpenseId(exp.id);
        setExpenseDesc(exp.Description);
        setExpenseRupees((exp.totalamount / 100).toFixed(2));
        setPaidByUserid(exp.paidByUserid);
        setSplittype(exp.splittype);
        setSelectedMemberIds(exp.splits.map((s) => s.userid));

        const exactMap: Record<string, string> = {};
        const bpsMap: Record<string, string> = {};
        for (const s of exp.splits) {
            exactMap[s.userid] = (s.owedAmountPaise / 100).toFixed(2);
            if (s.shareBps != null) {
                bpsMap[s.userid] = (s.shareBps / 100).toString();
            }
        }
        setExactRupeesByUser(exactMap);
        setPercentByUser(bpsMap);
    }

    function resetExpenseForm() {
        setEditingExpenseId(null);
        setExpenseDesc('');
        setExpenseRupees('');
        setSplittype('EQUAL');
        setSelectedMemberIds(members.map((m) => m.userId));
        setPaidByUserid(isAdmin ? defaultPayerId || members[0]?.userId || '' : currentUserId || '');
        setExactRupeesByUser({});
        setPercentByUser({});
    }

    async function handleSaveExpense(e: React.FormEvent) {
        e.preventDefault();
        if (!groupId || !paidByUserid) return;
        if (!isAdmin && paidByUserid !== currentUserId) {
            onError('Only a group admin can record an expense paid by another member.');
            return;
        }
        onError('');
        onNotice('');
        setLoading(true);
        try {
            const totalAmount = rupeesToPaise(expenseRupees);
            const participants = selectedMemberIds;

            if (participants.length === 0) {
                throw new Error('Select at least one member to split with.');
            }

            const splits: SplitItemRequest[] = participants.map((userid) => {
                if (splittype === 'EXACT') {
                    return { userid, amountOwed: rupeesToPaise(exactRupeesByUser[userid] ?? '0') };
                }
                if (splittype === 'PERCENTAGE') {
                    const pct = Number(percentByUser[userid] ?? '0');
                    return { userid, shareBps: Math.round(pct * 100) };
                }
                return { userid };
            });

            const payload: CreateExpenseRequest = {
                paidByUserid,
                Description: expenseDesc.trim(),
                totalAmount,
                splittype,
                splits,
            };

            if (editingExpenseId) {
                await apiFetch<CreateExpenseResponse>(`/groups/${groupId}/expenses/${editingExpenseId}`, {
                    method: 'PUT',
                    body: JSON.stringify(payload),
                });
                onNotice('Expense updated.');
            } else {
                await apiFetch<CreateExpenseResponse>(`/groups/${groupId}/expenses`, {
                    method: 'POST',
                    body: JSON.stringify(payload),
                });
                onNotice('Expense added.');
            }

            resetExpenseForm();
            await onMutated();
        } catch (err) {
            onError(err instanceof Error ? err.message : 'Could not save expense');
        } finally {
            setLoading(false);
        }
    }

    async function handleDeleteExpense(expenseId: string) {
        if (!groupId) return;
        onError('');
        onNotice('');
        setLoading(true);
        try {
            await apiFetch<void>(`/groups/${groupId}/expenses/${expenseId}`, { method: 'DELETE' });
            if (editingExpenseId === expenseId) resetExpenseForm();
            await onMutated();
            onNotice('Expense deleted.');
        } catch (err) {
            onError(err instanceof Error ? err.message : 'Could not delete expense');
        } finally {
            setLoading(false);
        }
    }

    return (
        <>
            <form
                onSubmit={handleSaveExpense}
                style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 14,
                    padding: 18,
                    display: 'grid',
                    gap: 12,
                }}
            >
                <h3 style={{ margin: 0, fontSize: 16 }}>
                    {editingExpenseId ? 'Edit expense' : 'Add expense'}
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 10 }}>
                    <input
                        type="text"
                        required
                        value={expenseDesc}
                        onChange={(e) => setExpenseDesc(e.target.value)}
                        placeholder="Description (e.g. Mess dinner)"
                        style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-light)' }}
                    />
                    <input
                        type="text"
                        required
                        value={expenseRupees}
                        onChange={(e) => setExpenseRupees(e.target.value)}
                        placeholder="Amount (₹)"
                        style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-light)' }}
                    />
                    {isAdmin ? (
                        <select
                            value={paidByUserid}
                            onChange={(e) => setPaidByUserid(e.target.value)}
                            style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-light)' }}
                        >
                            {payerOptions.map((m) => (
                                <option key={m.userId} value={m.userId}>
                                    Paid by {m.name}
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
                            Paid by {currentPayerName}
                        </div>
                    )}
                    <select
                        value={splittype}
                        onChange={(e) => setSplittype(e.target.value)}
                        style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-light)' }}
                    >
                        <option value="EQUAL">EQUAL</option>
                        <option value="EXACT">EXACT</option>
                        <option value="PERCENTAGE">PERCENTAGE</option>
                    </select>
                </div>

                <div style={{ display: 'grid', gap: 8 }}>
                    {members.map((m) => {
                        const checked = selectedMemberIds.includes(m.userId);
                        return (
                            <div
                                key={m.userId}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                    flexWrap: 'wrap',
                                }}
                            >
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleMemberSplit(m.userId)}
                                    />
                                    {m.name}
                                </label>
                                {checked && splittype === 'EXACT' && (
                                    <input
                                        type="text"
                                        placeholder="₹ owed"
                                        value={exactRupeesByUser[m.userId] ?? ''}
                                        onChange={(e) =>
                                            setExactRupeesByUser((prev) => ({ ...prev, [m.userId]: e.target.value }))
                                        }
                                        style={{ width: 120, padding: 6, borderRadius: 6, border: '1px solid var(--border-light)' }}
                                    />
                                )}
                                {checked && splittype === 'PERCENTAGE' && (
                                    <input
                                        type="text"
                                        placeholder="% share"
                                        value={percentByUser[m.userId] ?? ''}
                                        onChange={(e) =>
                                            setPercentByUser((prev) => ({ ...prev, [m.userId]: e.target.value }))
                                        }
                                        style={{ width: 120, padding: 6, borderRadius: 6, border: '1px solid var(--border-light)' }}
                                    />
                                )}
                            </div>
                        );
                    })}
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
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
                        {editingExpenseId ? 'Update expense' : 'Save expense'}
                    </button>
                    {editingExpenseId && (
                        <button
                            type="button"
                            onClick={resetExpenseForm}
                            style={{
                                padding: '9px 14px',
                                borderRadius: 8,
                                border: '1px solid var(--border-light)',
                                background: 'var(--bg-surface)',
                            }}
                        >
                            Cancel
                        </button>
                    )}
                </div>
            </form>

            <div style={{ display: 'grid', gap: 10 }}>
                {expenses.map((exp) => {
                    const canManage = isAdmin || exp.paidByUserid === currentUserId;
                    return (
                        <div
                            key={exp.id}
                            style={{
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-light)',
                                borderRadius: 12,
                                padding: 16,
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 12,
                                flexWrap: 'wrap',
                            }}
                        >
                            <div>
                                <div style={{ fontWeight: 700 }}>{exp.Description}</div>
                                <div style={{ fontSize: 13, color: 'var(--blue-muted)' }}>
                                    Paid by {exp.paidByName} · {exp.splittype} · {formatPaise(exp.totalamount)}
                                </div>
                            </div>
                            {canManage && (
                                <div style={{ display: 'flex', gap: 8 }}>
                                    <button
                                        type="button"
                                        onClick={() => startEditExpense(exp)}
                                        style={{
                                            padding: '6px 12px',
                                            borderRadius: 8,
                                            border: '1px solid var(--border-light)',
                                            background: 'var(--bg-surface)',
                                        }}
                                    >
                                        Edit
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleDeleteExpense(exp.id)}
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
                            )}
                        </div>
                    );
                })}
            </div>
        </>
    );
}