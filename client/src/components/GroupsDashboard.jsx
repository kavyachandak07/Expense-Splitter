import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { supabase } from '../lib/supabase';
import GroupDetail from './GroupDetail';

export default function GroupsDashboard({ user }) {
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [groupName, setGroupName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function loadGroups() {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/groups');
      setGroups(data.groups || []);
    } catch (err) {
      setError(err.message || 'Could not load groups.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadGroups();
  }, []);

  async function handleCreateGroup(e) {
    e.preventDefault();
    if (!groupName.trim()) return;
    setError('');
    setSubmitting(true);
    try {
      const data = await apiRequest('/groups', {
        method: 'POST',
        body: JSON.stringify({ name: groupName.trim() }),
      });
      setGroups((prev) => [data.group, ...prev]);
      setGroupName('');
    } catch (err) {
      setError(err.message || 'Could not create group.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinGroup(e) {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setError('');
    setSubmitting(true);
    try {
      const data = await apiRequest('/groups/join', {
        method: 'POST',
        body: JSON.stringify({ invite_code: inviteCode.trim().toUpperCase() }),
      });
      setGroups((prev) => {
        const exists = prev.some((g) => g.id === data.group.id);
        return exists ? prev : [data.group, ...prev];
      });
      setInviteCode('');
    } catch (err) {
      setError(err.message || 'Could not join group.');
    } finally {
      setSubmitting(false);
    }
  }

  if (selectedGroupId) {
    return (
      <GroupDetail
        groupId={selectedGroupId}
        currentUser={user}
        onBack={() => {
          setSelectedGroupId(null);
          loadGroups();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Expense Splitter</h1>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg px-3 py-1.5 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <form
            onSubmit={handleCreateGroup}
            className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
          >
            <h2 className="text-sm font-semibold text-slate-900">Create a Group</h2>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="e.g. Canteen Gang"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-medium py-2 rounded-lg text-sm cursor-pointer"
            >
              Create Group
            </button>
          </form>

          <form
            onSubmit={handleJoinGroup}
            className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
          >
            <h2 className="text-sm font-semibold text-slate-900">Join with Invite Code</h2>
            <input
              type="text"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="e.g. A1B2C3"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-medium py-2 rounded-lg text-sm cursor-pointer"
            >
              Join Group
            </button>
          </form>
        </div>

        <section className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Your Groups</h2>

          {loading ? (
            <p className="text-sm text-slate-500 py-4">Loading groups...</p>
          ) : groups.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No groups yet. Create one above or join with a friend&apos;s invite code.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {groups.map((group) => (
                <li key={group.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-slate-900">{group.name}</p>
                    <p className="text-xs text-slate-500">
                      Invite Code: <span className="font-mono font-semibold">{group.invite_code}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedGroupId(group.id)}
                    className="text-xs font-medium text-indigo-600 hover:text-indigo-800 border border-indigo-200 hover:bg-indigo-50 rounded-lg px-3 py-1.5 cursor-pointer"
                  >
                    Open →
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
