import { useEffect, useState } from 'react';
import {
    apiFetch,
    clearSession,
    getStoredUser,
    getToken,
    setAuthSession,
    type StoredUser,
} from './api/client';
import { formatPaise } from './lib/money';
import type {
    AuthResponse,
    GroupDetailResponse,
    GroupSummaryResponse,
    MemberBalanceReport,
} from './types/splitter';

export default function App() {
    const [token, setAuthToken] = useState<string | null>(getToken());
    const [currentUser, setCurrentUser] = useState<StoredUser | null>(getStoredUser());
    const [mode, setMode] = useState<'login' | 'signup'>('login');

    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [upiId, setUpiId] = useState('');

    const [groups, setGroups] = useState<GroupSummaryResponse[]>([]);
    const [selectedGroupId, setSelectedGroupId] = useState<string>('');
    const [groupDetail, setGroupDetail] = useState<GroupDetailResponse | null>(null);
    const [balances, setBalances] = useState<MemberBalanceReport[]>([]);

    const [newGroupName, setNewGroupName] = useState('');
    const [newMemberEmail, setNewMemberEmail] = useState('');

    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [loading, setLoading] = useState(false);

    async function fetchGroups(preferredId?: string) {
        const list = await apiFetch<GroupSummaryResponse[]>('/groups');
        setGroups(list);
        if (list.length === 0) {
            setSelectedGroupId('');
            setGroupDetail(null);
            setBalances([]);
            return;
        }
        const targetId =
            preferredId && list.some((g) => g.id === preferredId)
                ? preferredId
                : selectedGroupId && list.some((g) => g.id === selectedGroupId)
                    ? selectedGroupId
                    : list[0].id;
        setSelectedGroupId(targetId);
    }

    async function loadGroupWorkspace(groupId: string) {
        if (!groupId) return;
        setError('');
        setLoading(true);
        try {
            const [detail, balanceList] = await Promise.all([
                apiFetch<GroupDetailResponse>(`/groups/${groupId}`),
                apiFetch<MemberBalanceReport[]>(`/groups/${groupId}/balances`),
            ]);
            setGroupDetail(detail);
            setBalances(balanceList);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not load group');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        if (!token) return;
        setError('');
        fetchGroups().catch((err) => {
            setError(err instanceof Error ? err.message : 'Could not load groups');
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token]);

    useEffect(() => {
        if (!token || !selectedGroupId) return;
        loadGroupWorkspace(selectedGroupId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, selectedGroupId]);

    async function handleAuth(e: React.FormEvent) {
        e.preventDefault();
        setError('');
        setNotice('');
        setLoading(true);
        try {
            const endpoint = mode === 'signup' ? '/auth/signup' : '/auth/login';
            const payload =
                mode === 'signup'
                    ? { name: name.trim(), email: email.trim(), password, upiId: upiId.trim() }
                    : { email: email.trim(), password };

            const auth = await apiFetch<AuthResponse>(endpoint, {
                method: 'POST',
                body: JSON.stringify(payload),
            });

            setAuthSession(auth);
            setAuthToken(auth.token);
            setCurrentUser({
                userID: auth.userID,
                name: auth.name,
                email: auth.email,
            });
            setPassword('');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Authentication failed');
        } finally {
            setLoading(false);
        }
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
            const added = await apiFetch<{ name: string; email: string }>(
                `/groups/${selectedGroupId}/members`,
                {
                    method: 'POST',
                    body: JSON.stringify({ email: newMemberEmail.trim() }),
                }
            );
            setNewMemberEmail('');
            await loadGroupWorkspace(selectedGroupId);
            setNotice(`Added ${added.name} (${added.email}).`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not add member');
        } finally {
            setLoading(false);
        }
    }

    function handleLogout() {
        clearSession();
        setAuthToken(null);
        setCurrentUser(null);
        setGroups([]);
        setSelectedGroupId('');
        setGroupDetail(null);
        setBalances([]);
    }

    if (!token) {
        return (
            <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
                <form
                    onSubmit={handleAuth}
                    style={{
                        width: '100%',
                        maxWidth: 420,
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 16,
                        padding: 32,
                        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.05)',
                    }}
                >
                    <h1 style={{ margin: '0 0 6px', fontSize: 24 }}>Splitter</h1>
                    <p style={{ margin: '0 0 24px', color: 'var(--blue-muted)', fontSize: 14 }}>
                        {mode === 'login'
                            ? 'Sign in to view your groups and balances.'
                            : 'Create your student account to split expenses.'}
                    </p>

                    {mode === 'signup' && (
                        <>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                                Full name
                            </label>
                            <input
                                type="text"
                                required
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="Shubh Jain"
                                style={{
                                    width: '100%',
                                    padding: '10px 12px',
                                    borderRadius: 10,
                                    border: '1px solid var(--border-light)',
                                    marginBottom: 14,
                                }}
                            />
                        </>
                    )}

                    <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                        Email
                    </label>
                    <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="shubh@iitr.ac.in"
                        style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: '1px solid var(--border-light)',
                            marginBottom: 14,
                        }}
                    />

                    <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                        Password
                    </label>
                    <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: '1px solid var(--border-light)',
                            marginBottom: mode === 'signup' ? 14 : 20,
                        }}
                    />

                    {mode === 'signup' && (
                        <>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                                UPI ID
                            </label>
                            <input
                                type="text"
                                required
                                value={upiId}
                                onChange={(e) => setUpiId(e.target.value)}
                                placeholder="shubh@upi"
                                style={{
                                    width: '100%',
                                    padding: '10px 12px',
                                    borderRadius: 10,
                                    border: '1px solid var(--border-light)',
                                    marginBottom: 20,
                                }}
                            />
                        </>
                    )}

                    {error && (
                        <p style={{ color: 'var(--negative)', fontSize: 13, margin: '0 0 14px' }}>{error}</p>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        style={{
                            width: '100%',
                            padding: '11px 16px',
                            borderRadius: 10,
                            border: 'none',
                            background: 'var(--blue-primary)',
                            color: '#fff',
                            fontWeight: 600,
                            fontSize: 15,
                        }}
                    >
                        {loading
                            ? mode === 'login'
                                ? 'Signing in...'
                                : 'Creating account...'
                            : mode === 'login'
                                ? 'Sign in'
                                : 'Create account'}
                    </button>

                    <p
                        style={{
                            margin: '18px 0 0',
                            fontSize: 13,
                            color: 'var(--blue-muted)',
                            textAlign: 'center',
                        }}
                    >
                        {mode === 'login' ? 'New here? ' : 'Already have an account? '}
                        <button
                            type="button"
                            onClick={() => {
                                setMode(mode === 'login' ? 'signup' : 'login');
                                setError('');
                            }}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--blue-primary)',
                                fontWeight: 600,
                                padding: 0,
                            }}
                        >
                            {mode === 'login' ? 'Create account' : 'Sign in'}
                        </button>
                    </p>
                </form>
            </div>
        );
    }

    return (
        <div style={{ maxWidth: 1020, margin: '0 auto', padding: 24 }}>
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
                    gridTemplateColumns: 'minmax(250px, 310px) 1fr',
                    gap: 20,
                    alignItems: 'start',
                }}
            >
                {/* Groups sidebar */}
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
                                        border: active
                                            ? '1px solid var(--blue-primary)'
                                            : '1px solid var(--border-light)',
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
                        {groups.length === 0 && (
                            <p style={{ margin: 0, fontSize: 13, color: 'var(--blue-muted)' }}>
                                No groups yet. Create one above.
                            </p>
                        )}
                    </div>
                </aside>

                {/* Active group workspace */}
                <section style={{ display: 'grid', gap: 16 }}>
                    {error && (
                        <p style={{ color: 'var(--negative)', fontSize: 14, margin: 0 }}>{error}</p>
                    )}
                    {notice && (
                        <p style={{ color: 'var(--positive)', fontSize: 14, margin: 0 }}>{notice}</p>
                    )}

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
                            </div>

                            {/* Members */}
                            <div
                                style={{
                                    background: 'var(--bg-surface)',
                                    border: '1px solid var(--border-light)',
                                    borderRadius: 14,
                                    padding: 18,
                                }}
                            >
                                <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Members</h3>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                    {groupDetail.members.map((member) => (
                                        <span
                                            key={member.userId}
                                            style={{
                                                background: 'var(--bg-subtle)',
                                                color: 'var(--blue-hover)',
                                                borderRadius: 999,
                                                padding: '5px 12px',
                                                fontSize: 13,
                                            }}
                                        >
                      {member.name} · {member.role}
                    </span>
                                    ))}
                                </div>
                            </div>

                            {/* Balances */}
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
                                            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                        <span
                            style={{
                                fontSize: 12,
                                background: 'var(--bg-subtle)',
                                color: 'var(--blue-hover)',
                                padding: '3px 8px',
                                borderRadius: 999,
                            }}
                        >
                          Sent {formatPaise(m.settlementPaidPaise)}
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
                          Received {formatPaise(m.settlementReceivedPaise)}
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
                            {loading ? 'Loading workspace...' : 'Select or create a group to get started.'}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}