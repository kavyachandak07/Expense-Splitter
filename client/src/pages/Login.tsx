
import { useState, type FormEvent } from 'react'
import { useAuth } from '../context/AuthContext'

interface LoginProps {
    onRegisterClick: () => void
    theme: 'light' | 'dark'
    onToggleTheme: () => void
}

export default function Login({
    onRegisterClick,
    theme,
    onToggleTheme,
}: LoginProps) {
    const { login } = useAuth()

    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setError('')
        setLoading(true)

        try {
            await login({ email, password })
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Login failed')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="relative flex min-h-screen items-center justify-center bg-slate-50 px-5 py-10 dark:bg-slate-950">
            <button
                type="button"
                onClick={onToggleTheme}
                aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
                className="absolute right-5 top-5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
                {theme === 'light' ? 'Dark mode' : 'Light mode'}
            </button>
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">                <div className="mb-8 text-center">
                <h1 className="text-3xl font-bold text-indigo-700">Hostel Split</h1>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                    IIT Roorkee Edition
                </p>
                <h2 className="mt-8 text-xl font-semibold">Welcome back</h2>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                    Sign in with your IIT Roorkee email
                </p>
            </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                    <div>
                        <label htmlFor="email" className="mb-2 block text-sm font-medium">
                            IITR Email
                        </label>
                        <input
                            id="email"
                            type="email"
                            required
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder="yourname@iitr.ac.in"
                            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400" />
                    </div>

                    <div>
                        <label htmlFor="password" className="mb-2 block text-sm font-medium">
                            Password
                        </label>
                        <input
                            id="password"
                            type="password"
                            required
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Enter your password"
                            className="w-full rounded-xl border border-slate-300 bg-transparent px-4 py-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700"
                        />
                    </div>

                    {error && (
                        <p role="alert" className="text-sm text-red-600">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {loading ? 'Signing in...' : 'Sign In'}
                    </button>
                </form>

                <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Don't have an account?{' '}
                    <button
                        type="button"
                        onClick={onRegisterClick}
                        className="font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                        Register
                    </button>
                </p>
            </div>
        </div>
    )
}
