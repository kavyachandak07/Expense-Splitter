import { useEffect, useState } from 'react';
import AuthForm from './components/AuthForm';
import GroupsDashboard from './components/GroupsDashboard';
import { isSupabaseConfigured, supabase } from './lib/supabase';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md bg-white border border-amber-200 rounded-2xl p-6 text-sm text-slate-700 space-y-2">
          <h1 className="text-base font-bold text-slate-900">Supabase Not Configured</h1>
          <p>
            Copy <code className="font-mono bg-slate-100 px-1 rounded">client/.env.example</code> to{' '}
            <code className="font-mono bg-slate-100 px-1 rounded">client/.env</code> and add your{' '}
            <code className="font-mono bg-slate-100 px-1 rounded">VITE_SUPABASE_URL</code> and{' '}
            <code className="font-mono bg-slate-100 px-1 rounded">VITE_SUPABASE_ANON_KEY</code>.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  return session ? <GroupsDashboard user={session.user} /> : <AuthForm />;
}
