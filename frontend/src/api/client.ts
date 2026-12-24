import type { AuthResponse } from '../types/splitter';

const BASE_URL = 'http://localhost:8080';
const TOKEN_KEY = 'splitter_token';
const USER_KEY = 'splitter_user';

export type StoredUser = Omit<AuthResponse, 'token'>;

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);

export function getStoredUser(): StoredUser | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
        return JSON.parse(raw) as StoredUser;
    } catch {
        return null;
    }
}

export function setAuthSession(auth: AuthResponse) {
    localStorage.setItem(TOKEN_KEY, auth.token);
    const user: StoredUser = {
        userID: auth.userID,
        name: auth.name,
        email: auth.email,
    };
    localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
    const token = getToken();
    const res = await fetch(`${BASE_URL}${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...options.headers,
        },
    });

    if (res.status === 401) {
        clearSession();
        throw new Error('Session expired. Please sign in again.');
    }
    if (!res.ok) {
        const raw = await res.text();
        let message = raw;
        try {
            const parsed = JSON.parse(raw) as { message?: string; error?: string };
            message = parsed.message || parsed.error || raw;
        } catch {

        }
        throw new Error(message || `Request failed (${res.status})`);
    }
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
}