
import { useEffect, useRef, useState } from 'react'
import { verifyUserEmail } from '../services/auth.service'

interface VerifyEmailProps {
    onLoginClick: () => void
}

export default function VerifyEmail({ onLoginClick }: VerifyEmailProps) {
    const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
    const [message, setMessage] = useState('Verifying your email...')
    const verificationStarted = useRef(false)

    useEffect(() => {
        if (verificationStarted.current) return
        verificationStarted.current = true
        const token = new URLSearchParams(window.location.search).get('token')

        if (!token) {
            setStatus('error')
            setMessage('Verification token is missing.')
            return
        }

        verifyUserEmail(token)
            .then((response) => {
                setStatus('success')
                setMessage(response.message)
            })
            .catch((error: unknown) => {
                setStatus('error')
                setMessage(
                    error instanceof Error ? error.message : 'Email verification failed.',
                )
            })
    }, [])

    return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-5 dark:bg-slate-950">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h1 className="text-3xl font-bold text-indigo-700">Hostel Split</h1>

                <h2 className="mt-8 text-xl font-semibold">Email verification</h2>

                <p
                    role="status"
                    className={`mt-4 text-sm ${status === 'error'
                            ? 'text-red-600'
                            : status === 'success'
                                ? 'text-green-600'
                                : 'text-slate-500 dark:text-slate-400'
                        }`}
                >
                    {message}
                </p>

                {status !== 'loading' && (
                    <button
                        type="button"
                        onClick={onLoginClick}
                        className="mt-8 w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                        Go to Login
                    </button>
                )}
            </div>
        </div>
    )
}
