import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { groupApi } from '../services/api';

export default function DashboardPage() {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const loadGroups = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await groupApi.list();
      setGroups(data.groups);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGroups();
  }, []);

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const data = await groupApi.create({ name, description });
      setGroups((prev) => [data.group, ...prev]);
      setName('');
      setDescription('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="container">
      <div className="grid-two">
        <div className="card">
          <h3>Create a Group</h3>
          <p className="muted">Group roommates, friends, or trip companions together.</p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleCreateGroup}>
            <div className="form-group">
              <label htmlFor="group-name">Group Name</label>
              <input
                id="group-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Hostel Room 304"
                required
                minLength={2}
              />
            </div>

            <div className="form-group">
              <label htmlFor="group-desc">Description (optional)</label>
              <textarea
                id="group-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mess bills, Wi-Fi, groceries"
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Group'}
            </button>
          </form>
        </div>

        <div className="card">
          <h3>Your Groups</h3>
          {loading ? (
            <p className="muted">Loading groups...</p>
          ) : groups.length === 0 ? (
            <p className="muted">No groups yet. Create your first group on the left.</p>
          ) : (
            <div className="group-list">
              {groups.map((group) => (
                <div key={group.id} className="group-item">
                  <div>
                    <strong>{group.name}</strong>
                    {group.description && <div className="muted">{group.description}</div>}
                    <div className="muted" style={{ marginTop: '0.25rem' }}>
                      {group.member_count} {group.member_count === 1 ? 'member' : 'members'} ·{' '}
                      <span className="badge">{group.my_role}</span>
                    </div>
                  </div>
                  <Link to={`/groups/${group.id}`} className="btn btn-secondary">
                    Manage
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
