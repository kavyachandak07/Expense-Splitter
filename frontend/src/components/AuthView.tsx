import { useState } from 'react';
import { apiFetch, setAuthSession, type StoredUser } from '../api/client';
import type { AuthResponse } from '../types/splitter';

interface AuthViewProps {
    onSuccess: (token: string, user: StoredUser) => void;
}

export function AuthView({ onSuccess }: AuthViewProps) {
    const [mode, setMode] = useState<'login' | 'signup'>('login');
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [upiId, setUpiId] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    async function handleAuth(e: React.FormEvent) {
        e.preventDefault();
        setError('');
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
            onSuccess(auth.token, { userID: auth.userID, name: auth.name, email: auth.email });
            setPassword('');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Authentication failed');
        } finally {
            setLoading(false);
        }
    }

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
                }}
            >
                <h1 style={{ margin: '0 0 6px', fontSize: 24 }}>Splitter</h1>
                <p style={{ margin: '0 0 24px', color: 'var(--blue-muted)', fontSize: 14 }}>
                    {mode === 'login' ? 'Sign in to your account.' : 'Create your account.'}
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

                {error && <p style={{ color: 'var(--negative)', fontSize: 13, margin: '0 0 14px' }}>{error}</p>}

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
                    }}
                >
                    {loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
                </button>

                <p style={{ margin: '18px 0 0', fontSize: 13, color: 'var(--blue-muted)', textAlign: 'center' }}>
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