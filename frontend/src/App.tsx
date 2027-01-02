import { useState } from 'react';
import { apiFetch, clearSession, getStoredUser, getToken, type StoredUser } from './api/client';
import { AuthView } from './components/AuthView';
import { BalancesTab } from './components/BalancesTab';
import { ExpensesTab } from './components/ExpensesTab';
import { SettlementsTab } from './components/SettlementsTab';
import { useGroupWorkspace } from './hooks/useGroupWorkspace';
import type { GroupSummaryResponse, SettlementRecordResponse } from './types/splitter';

type WorkspaceTab = 'balances' | 'expenses' | 'settlements';

export default function App() {
    const [token, setAuthToken] = useState<string | null>(getToken());
    const [currentUser, setCurrentUser] = useState<StoredUser | null>(getStoredUser());
    const [activeTab, setActiveTab] = useState<WorkspaceTab>('balances');
    const [newGroupName, setNewGroupName] = useState('');
    const [newMemberEmail, setNewMemberEmail] = useState('');
    const [notice, setNotice] = useState('');
    const [actionError, setActionError] = useState('');

    const {
        groups,
        selectedGroupId,
        setSelectedGroupId,
        groupDetail,
        balances,
        expenses,
        plan,
        settlements,
        loading,
        setLoading,
        error: workspaceError,
        setError: setWorkspaceError,
        fetchGroups,
        loadGroupWorkspace,
        clearWorkspace,
    } = useGroupWorkspace(token, currentUser);

    const error = actionError || workspaceError;

    function setError(msg: string) {
        setActionError(msg);
        setWorkspaceError('');
    }

    async function handleCreateGroup(e: React.FormEvent) {
        e.preventDefault();
        if (!newGroupName.trim()) return;
        setError('');
        setNotice('');
        setLoading(true);
        try {
            const created = await apiFetch<GroupSummaryResponse>('/groups', {
                method: 'POST',
                body: JSON.stringify({ name: newGroupName.trim() }),
            });
            setNewGroupName('');
            await fetchGroups(created.id);
            setNotice(`Created "${created.name}".`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not create group');
        } finally {
            setLoading(false);
        }
    }

    async function handleAddMember(e: React.FormEvent) {
        e.preventDefault();
        if (!selectedGroupId || !newMemberEmail.trim()) return;
        setError('');
        setNotice('');
        setLoading(true);
        try {
            const added = await apiFetch<Partial<{ name: string; email: string }>>(
                `/groups/${selectedGroupId}/members`,
                { method: 'POST', body: JSON.stringify({ email: newMemberEmail.trim() }) }
            );
            setNewMemberEmail('');
            await loadGroupWorkspace(selectedGroupId);
            setNotice(`Added ${added.name ?? added.email ?? 'member'}.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not add member');
        } finally {
            setLoading(false);
        }
    }

    async function recordSettlementPayload(payload: {
        fromUserId: string;
        toUserId: string;
        amountPaise: number;
    }) {
        if (!selectedGroupId) return;
        setError('');
        setNotice('');
        setLoading(true);
        try {
            await apiFetch<SettlementRecordResponse>(`/groups/${selectedGroupId}/settlements`, {
                method: 'POST',
                body: JSON.stringify(payload),
            });
            await loadGroupWorkspace(selectedGroupId);
            setNotice('Settlement recorded.');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not record settlement');
        } finally {
            setLoading(false);
        }
    }

    async function handleDeleteGroup() {
        if (!selectedGroupId || !groupDetail || !isAdmin) return;
        const confirmed = window.confirm(
            `Delete "${groupDetail.name}"? This will permanently remove all members, expenses, and settlements in this group.`
        );
        if (!confirmed) return;
        setError('');
        setNotice('');
        setLoading(true);
        try {
            await apiFetch<void>(`/groups/${selectedGroupId}`, { method: 'DELETE' });
            const deletedName = groupDetail.name;
            setActiveTab('balances');
            await fetchGroups();
            setNotice(`Deleted "${deletedName}".`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not delete group');
        } finally {
            setLoading(false);
        }
    }

    function handleLogout() {
        clearSession();
        setAuthToken(null);
        setCurrentUser(null);
        clearWorkspace();
    }

    if (!token) {
        return (
            <AuthView
                onSuccess={(nextToken, user) => {
                    setAuthToken(nextToken);
                    setCurrentUser(user);
                }}
            />
        );
    }

    const activeGroup = groups.find((g) => g.id === selectedGroupId);
    const isAdmin = activeGroup?.CurrentUserrole === 'ADMIN';

    return (
        <div style={{ maxWidth: 1080, margin: '0 auto', padding: 24 }}>
            <header
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 24,
                    gap: 12,
                    flexWrap: 'wrap',
                }}
            >
                <div>
                    <h1 style={{ margin: 0, fontSize: 24 }}>Splitter</h1>
                    {currentUser && (
                        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--blue-muted)' }}>
                            {currentUser.name} · {currentUser.email}
                        </p>
                    )}
                </div>
                <button
                    onClick={handleLogout}
                    style={{
                        padding: '8px 14px',
                        borderRadius: 8,
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-surface)',
                        color: 'var(--blue-deep)',
                        fontWeight: 500,
                    }}
                >
                    Sign out
                </button>
            </header>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(240px, 300px) 1fr',
                    gap: 20,
                    alignItems: 'start',
                }}
            >
                <aside
                    style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 14,
                        padding: 16,
                    }}
                >
                    <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Your groups</h2>
                    <form onSubmit={handleCreateGroup} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                        <input
                            type="text"
                            required
                            value={newGroupName}
                            onChange={(e) => setNewGroupName(e.target.value)}
                            placeholder="New group name"
                            style={{
                                flex: 1,
                                minWidth: 0,
                                padding: '8px 10px',
                                borderRadius: 8,
                                border: '1px solid var(--border-light)',
                            }}
                        />
                        <button
                            type="submit"
                            disabled={loading}
                            style={{
                                padding: '8px 12px',
                                borderRadius: 8,
                                border: 'none',
                                background: 'var(--blue-primary)',
                                color: '#fff',
                                fontWeight: 600,
                            }}
                        >
                            Add
                        </button>
                    </form>

                    <div style={{ display: 'grid', gap: 8 }}>
                        {groups.map((g) => {
                            const active = g.id === selectedGroupId;
                            return (
                                <button
                                    key={g.id}
                                    type="button"
                                    onClick={() => setSelectedGroupId(g.id)}
                                    style={{
                                        textAlign: 'left',
                                        padding: '10px 12px',
                                        borderRadius: 10,
                                        border: active ? '1px solid var(--blue-primary)' : '1px solid var(--border-light)',
                                        background: active ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                                        color: 'var(--blue-deep)',
                                    }}
                                >
                                    <div style={{ fontWeight: 600, fontSize: 14 }}>{g.name}</div>
                                    <div style={{ fontSize: 11, color: 'var(--blue-muted)', marginTop: 2 }}>
                                        Role: {g.CurrentUserrole}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </aside>

                <section style={{ display: 'grid', gap: 16 }}>
                    {error && <p style={{ color: 'var(--negative)', fontSize: 14, margin: 0 }}>{error}</p>}
                    {notice && <p style={{ color: 'var(--positive)', fontSize: 14, margin: 0 }}>{notice}</p>}

                    {groupDetail ? (
                        <>
                            <div
                                style={{
                                    background: 'var(--bg-surface)',
                                    border: '1px solid var(--border-light)',
                                    borderRadius: 14,
                                    padding: 18,
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: 12,
                                }}
                            >
                                <div>
                                    <h2 style={{ margin: 0, fontSize: 20 }}>{groupDetail.name}</h2>
                                    <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--blue-muted)' }}>
                                        Created by {groupDetail.createdByName} · {groupDetail.members.length} members
                                    </p>
                                </div>

                                {isAdmin ? (
                                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                        <form onSubmit={handleAddMember} style={{ display: 'flex', gap: 8 }}>
                                            <input
                                                type="email"
                                                required
                                                value={newMemberEmail}
                                                onChange={(e) => setNewMemberEmail(e.target.value)}
                                                placeholder="Invite member by email"
                                                style={{
                                                    padding: '8px 12px',
                                                    borderRadius: 8,
                                                    border: '1px solid var(--border-light)',
                                                }}
                                            />
                                            <button
                                                type="submit"
                                                disabled={loading}
                                                style={{
                                                    padding: '8px 14px',
                                                    borderRadius: 8,
                                                    border: 'none',
                                                    background: 'var(--blue-primary)',
                                                    color: '#fff',
                                                    fontWeight: 600,
                                                }}
                                            >
                                                Invite
                                            </button>
                                        </form>
                                        <button
                                            type="button"
                                            disabled={loading}
                                            onClick={handleDeleteGroup}
                                            style={{
                                                padding: '8px 14px',
                                                borderRadius: 8,
                                                border: 'none',
                                                background: 'var(--negative)',
                                                color: '#fff',
                                                fontWeight: 600,
                                            }}
                                        >
                                            Delete group
                                        </button>
                                    </div>
                                ) : (
                                    <span style={{ fontSize: 12, color: 'var(--blue-muted)' }}>Admin only</span>
                                )}
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                {(['balances', 'expenses', 'settlements'] as WorkspaceTab[]).map((tab) => (
                                    <button
                                        key={tab}
                                        type="button"
                                        onClick={() => setActiveTab(tab)}
                                        style={{
                                            padding: '8px 16px',
                                            borderRadius: 999,
                                            border:
                                                activeTab === tab
                                                    ? '1px solid var(--blue-primary)'
                                                    : '1px solid var(--border-light)',
                                            background: activeTab === tab ? 'var(--blue-primary)' : 'var(--bg-surface)',
                                            color: activeTab === tab ? '#fff' : 'var(--blue-deep)',
                                            fontWeight: 600,
                                            textTransform: 'capitalize',
                                        }}
                                    >
                                        {tab}
                                    </button>
                                ))}
                            </div>

                            {activeTab === 'balances' && (
                                <BalancesTab
                                    balances={balances}
                                    plan={plan}
                                    members={groupDetail.members}
                                    currentUserId={currentUser?.userID}
                                    isAdmin={isAdmin}
                                    loading={loading}
                                    onRecordSettlement={recordSettlementPayload}
                                />
                            )}

                            {activeTab === 'expenses' && (
                                <ExpensesTab
                                    groupId={groupDetail.id}
                                    members={groupDetail.members}
                                    defaultPayerId={currentUser?.userID}
                                    currentUserId={currentUser?.userID}
                                    isAdmin={isAdmin}
                                    expenses={expenses}
                                    loading={loading}
                                    setLoading={setLoading}
                                    onError={setError}
                                    onNotice={setNotice}
                                    onMutated={() => loadGroupWorkspace(groupDetail.id).then(() => undefined)}
                                />
                            )}

                            {activeTab === 'settlements' && (
                                <SettlementsTab
                                    groupId={groupDetail.id}
                                    members={groupDetail.members}
                                    defaultFromUserId={currentUser?.userID}
                                    currentUserId={currentUser?.userID}
                                    isAdmin={isAdmin}
                                    settlements={settlements}
                                    loading={loading}
                                    setLoading={setLoading}
                                    onError={setError}
                                    onNotice={setNotice}
                                    onRecordPayload={recordSettlementPayload}
                                    onMutated={() => loadGroupWorkspace(groupDetail.id).then(() => undefined)}
                                />
                            )}
                        </>
                    ) : (
                        <div
                            style={{
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-light)',
                                borderRadius: 14,
                                padding: 24,
                                color: 'var(--blue-muted)',
                            }}
                        >
                            {loading ? 'Loading workspace...' : 'Select or create a group.'}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}