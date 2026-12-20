import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { type Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router-dom';
import {
  deleteMyAccount,
  fetchMyProfile,
  updateMyProfile,
  uploadMyAvatar,
  type ProfileDto,
} from '../lib/api';
import { clearOfflineReadCache } from '../lib/offlineCache';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

export interface AuthActionResult {
  needsEmailVerification?: boolean;
  duplicateEmailSuspected?: boolean;
}

interface AuthContextValue {
  session: Session | null;
  accessToken: string | null;
  profile: ProfileDto | null;
  authLoading: boolean;
  profileLoading: boolean;
  profileError: Error | null;
  exitingRoute: string | null;
  isAuthenticated: boolean;
  supabaseReady: boolean;
  signUpWithOtp: (params: {
    fullName: string;
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  verifyEmailOtp: (params: { email: string; token: string }) => Promise<void>;
  resendSignupOtp: (email: string) => Promise<void>;
  signInWithPassword: (params: { email: string; password: string }) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  sendPasswordChangeOtp: () => Promise<void>;
  updatePassword: (password: string, nonce?: string) => Promise<void>;
  saveProfile: (payload: {
    full_name?: string;
    upi_id?: string | null;
    avatar_url?: string | null;
  }) => Promise<ProfileDto>;
  uploadAvatar: (file: File) => Promise<ProfileDto>;
  deleteAccount: () => Promise<{ deleted: boolean; anonymized_ledger_history: boolean }>;
  signOut: () => Promise<void>;
  clearExitingRoute: () => void;
  refetchProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeAuthError(error: unknown): Error {
  if (error instanceof Error) {
    const msg = error.message;
    if (/email not confirmed/i.test(msg)) {
      return new Error('Please verify your email OTP before logging in.');
    }
    if (/invalid login credentials/i.test(msg)) {
      return new Error('Incorrect email or password.');
    }
    if (/token has expired|otp_expired|invalid.*otp|otp_invalid/i.test(msg)) {
      return new Error(
        'Invalid or expired verification code. Check the code or request a new one.'
      );
    }
    if (/rate limit|too many requests|for security purposes/i.test(msg)) {
      return new Error('Too many attempts. Please wait a minute and try again.');
    }
    return error;
  }
  return new Error('Authentication request failed.');
}

function getCallbackUrl(path: string): string {
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabase = getSupabaseClient();
  const supabaseReady = isSupabaseConfigured() && supabase !== null;
  const queryClient = useQueryClient();

  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(supabaseReady);
  const [exitingRoute, setExitingRoute] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let mounted = true;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        setAuthLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setSession(null);
        setAuthLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoading(false);
      if (!nextSession) {
        queryClient.removeQueries({ queryKey: ['me'] });
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [queryClient, supabase]);

  const accessToken = session?.access_token ?? null;
  const isAuthenticated = Boolean(accessToken);

  const profileQuery = useQuery<ProfileDto, Error>({
    queryKey: ['me', session?.user.id ?? 'anon'],
    queryFn: () => {
      if (!accessToken) {
        throw new Error('Not authenticated');
      }
      return fetchMyProfile(accessToken);
    },
    enabled: Boolean(accessToken),
    retry: 1,
  });

  const requireClient = useCallback(() => {
    if (!supabase) {
      throw new Error(
        'Supabase auth environment variables are not configured in this build.'
      );
    }
    return supabase;
  }, [supabase]);

  const signUpWithOtp = useCallback(
    async ({
      fullName,
      email,
      password,
    }: {
      fullName: string;
      email: string;
      password: string;
    }): Promise<AuthActionResult> => {
      const client = requireClient();
      const { data, error } = await client.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: getCallbackUrl('/auth/callback'),
        },
      });
      if (error) {
        throw normalizeAuthError(error);
      }
      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        return { duplicateEmailSuspected: true };
      }
      if (data.session) {
        setSession(data.session);
        return { needsEmailVerification: false };
      }
      return { needsEmailVerification: true };
    },
    [requireClient]
  );

  const verifyEmailOtp = useCallback(
    async ({ email, token }: { email: string; token: string }) => {
      const client = requireClient();
      const { data, error } = await client.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: token.trim(),
        type: 'signup',
      });
      if (error || !data.session) {
        throw normalizeAuthError(
          error ?? new Error('Invalid or expired verification code.')
        );
      }
      setSession(data.session);
    },
    [requireClient]
  );

  const resendSignupOtp = useCallback(
    async (email: string) => {
      const client = requireClient();
      const { error } = await client.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
        options: {
          emailRedirectTo: getCallbackUrl('/auth/callback'),
        },
      });
      if (error) {
        throw normalizeAuthError(error);
      }
    },
    [requireClient]
  );

  const signInWithPassword = useCallback(
    async ({ email, password }: { email: string; password: string }) => {
      const client = requireClient();
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) {
        throw normalizeAuthError(error);
      }
      setSession(data.session);
    },
    [requireClient]
  );

  const signInWithGoogle = useCallback(async () => {
    const client = requireClient();
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getCallbackUrl('/auth/callback'),
      },
    });
    if (error) {
      throw normalizeAuthError(error);
    }
  }, [requireClient]);

  const requestPasswordReset = useCallback(
    async (email: string) => {
      const client = requireClient();
      const { error } = await client.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        {
          redirectTo: getCallbackUrl('/reset-password'),
        }
      );
      if (error) {
        throw normalizeAuthError(error);
      }
    },
    [requireClient]
  );

  const sendPasswordChangeOtp = useCallback(async () => {
    const client = requireClient();
    let email = session?.user.email?.trim().toLowerCase();
    if (!email) {
      const { data, error: userError } = await client.auth.getUser();
      if (userError || !data.user?.email) {
        throw new Error('Log in before requesting a verification code.');
      }
      email = data.user.email.trim().toLowerCase();
    }
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (error) {
      throw normalizeAuthError(error);
    }
  }, [requireClient, session]);

  const updatePassword = useCallback(
    async (password: string, otp?: string) => {
      const client = requireClient();
      if (otp !== undefined) {
        const cleanedOtp = otp.trim();
        if (!/^\d{6}$/.test(cleanedOtp)) {
          throw new Error('Enter the 6-digit verification OTP sent to your email.');
        }
        let email = session?.user.email?.trim().toLowerCase();
        if (!email) {
          const { data: userData, error: userError } = await client.auth.getUser();
          if (userError || !userData.user?.email) {
            throw new Error('Log in before updating your password.');
          }
          email = userData.user.email.trim().toLowerCase();
        }
        // Always verify via /verifyOtp rather than updateUser({ nonce }), because Supabase skips nonce checks for sessions < 24h old.
        const { data: verifyData, error: verifyError } = await client.auth.verifyOtp({
          email,
          token: cleanedOtp,
          type: 'email',
        });
        if (verifyError || !verifyData.session) {
          throw normalizeAuthError(
            verifyError ?? new Error('Invalid or expired verification code.')
          );
        }
        setSession(verifyData.session);
      }
      const { error } = await client.auth.updateUser({ password });
      if (error) {
        throw normalizeAuthError(error);
      }
    },
    [requireClient, session]
  );

  const saveProfile = useCallback(
    async (payload: {
      full_name?: string;
      upi_id?: string | null;
      avatar_url?: string | null;
    }) => {
      if (!accessToken) {
        throw new Error('Log in before updating your profile.');
      }
      const updated = await updateMyProfile(accessToken, payload);
      queryClient.setQueryData(['me', updated.id], updated);
      return updated;
    },
    [accessToken, queryClient]
  );

  const uploadAvatar = useCallback(
    async (file: File) => {
      if (!accessToken) {
        throw new Error('Log in before uploading a profile photo.');
      }
      const updated = await uploadMyAvatar(accessToken, file);
      queryClient.setQueryData(['me', updated.id], updated);
      return updated;
    },
    [accessToken, queryClient]
  );

  const signOut = useCallback(async () => {
    setExitingRoute('/welcome');
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    queryClient.clear();
    await clearOfflineReadCache();
  }, [queryClient, supabase]);

  const deleteAccount = useCallback(async () => {
    if (!accessToken) {
      throw new Error('Log in before deleting your account.');
    }
    const result = await deleteMyAccount(accessToken);
    setExitingRoute('/welcome');
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    setSession(null);
    queryClient.clear();
    await clearOfflineReadCache();
    return result;
  }, [accessToken, queryClient, supabase]);

  const clearExitingRoute = useCallback(() => {
    setExitingRoute(null);
  }, []);

  const refetchProfile = useCallback(async () => {
    await profileQuery.refetch();
  }, [profileQuery]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      accessToken,
      profile: profileQuery.data ?? null,
      authLoading,
      profileLoading: profileQuery.isLoading,
      profileError: profileQuery.error ?? null,
      exitingRoute,
      isAuthenticated,
      supabaseReady,
      signUpWithOtp,
      verifyEmailOtp,
      resendSignupOtp,
      signInWithPassword,
      signInWithGoogle,
      requestPasswordReset,
      sendPasswordChangeOtp,
      updatePassword,
      saveProfile,
      uploadAvatar,
      deleteAccount,
      signOut,
      clearExitingRoute,
      refetchProfile,
    }),
    [
      session,
      accessToken,
      profileQuery.data,
      profileQuery.isLoading,
      profileQuery.error,
      authLoading,
      exitingRoute,
      isAuthenticated,
      supabaseReady,
      signUpWithOtp,
      verifyEmailOtp,
      resendSignupOtp,
      signInWithPassword,
      signInWithGoogle,
      requestPasswordReset,
      sendPasswordChangeOtp,
      updatePassword,
      saveProfile,
      uploadAvatar,
      deleteAccount,
      signOut,
      clearExitingRoute,
      refetchProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { authLoading, isAuthenticated, exitingRoute } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Checking session"
        className="min-h-dvh w-full bg-[var(--bg-canvas)] flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md space-y-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <div className="skeleton-base skeleton-shimmer h-5 w-40 rounded" />
          <div className="skeleton-base skeleton-shimmer h-4 w-64 rounded" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (exitingRoute) {
      return <Navigate to={exitingRoute} replace />;
    }
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

export function GuestOnlyRoute({ children }: { children: ReactNode }) {
  const { authLoading, isAuthenticated, exitingRoute, clearExitingRoute } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (exitingRoute) {
      clearExitingRoute();
    }
  }, [clearExitingRoute, exitingRoute]);

  if (authLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Checking session"
        className="min-h-dvh w-full bg-[var(--bg-canvas)]"
      />
    );
  }

  if (isAuthenticated) {
    const rawFrom = (location.state as { from?: string } | null)?.from;
    const target =
      rawFrom && rawFrom.startsWith('/') && !rawFrom.startsWith('//')
        ? rawFrom
        : '/dashboard';
    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
}
