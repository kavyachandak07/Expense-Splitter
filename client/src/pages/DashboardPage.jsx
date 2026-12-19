import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { groupsApi } from '../services/api';

export default function DashboardPage() {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [memberEmailsInput, setMemberEmailsInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadGroups() {
      try {
        const data = await groupsApi.list();
        if (active) {
          setGroups(data.groups);
        }
      } catch (err) {
        if (active) {
          setError(err.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    loadGroups();
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateGroup(e) {
    e.preventDefault();
    setCreateError('');
    setCreating(true);

    const memberEmails = memberEmailsInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      const data = await groupsApi.create({ name, memberEmails });
      setGroups((prev) => [data.group, ...prev]);
      setName('');
      setMemberEmailsInput('');
    } catch (err) {
      setCreateError(err.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="dashboard-grid">
      <section className="card">
        <h2>Create a group</h2>
        <p className="muted">Add friends by their registered email addresses.</p>

        {createError && <div className="alert-error">{createError}</div>}

        <form onSubmit={handleCreateGroup} className="stack">
          <label className="field">
            <span>Group name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Bhawan Wing C, Rishikesh Trip"
            />
          </label>

          <label className="field">
            <span>Member emails (optional, comma-separated)</span>
            <input
              type="text"
              value={memberEmailsInput}
              onChange={(e) => setMemberEmailsInput(e.target.value)}
              placeholder="friend1@iitr.ac.in, friend2@iitr.ac.in"
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={creating}>
            {creating ? 'Creating...' : 'Create group'}
          </button>
        </form>
      </section>

      <section className="card">
        <h2>Your groups</h2>

        {loading && <p className="muted">Loading groups...</p>}
        {error && <div className="alert-error">{error}</div>}

        {!loading && !error && groups.length === 0 && (
          <p className="muted">No groups yet. Create your first group to get started.</p>
        )}

        <ul className="group-list">
          {groups.map((group) => (
            <li key={group.id} className="group-item">
              <Link to={`/groups/${group.id}`} className="group-link">
                <div>
                  <strong>{group.name}</strong>
                  <div className="muted small">
                    Created by {group.created_by_name}
                  </div>
                </div>
                <span className="badge">
                  {group.member_count} {Number(group.member_count) === 1 ? 'member' : 'members'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
