import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { groupsApi } from '../services/api';

export default function GroupDetailPage() {
  const { id } = useParams();
  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [memberEmail, setMemberEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [memberError, setMemberError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadGroup() {
      setLoading(true);
      setError('');
      try {
        const data = await groupsApi.getById(id);
        if (active) {
          setGroup(data.group);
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
    loadGroup();
    return () => {
      active = false;
    };
  }, [id]);

  async function handleAddMember(e) {
    e.preventDefault();
    setMemberError('');
    setAdding(true);
    try {
      const data = await groupsApi.addMember(id, memberEmail);
      setGroup((prev) => ({ ...prev, members: data.members }));
      setMemberEmail('');
    } catch (err) {
      setMemberError(err.message);
    } finally {
      setAdding(false);
    }
  }

  if (loading) {
    return <p className="muted">Loading group...</p>;
  }

  if (error) {
    return (
      <div className="card stack">
        <div className="alert-error">{error}</div>
        <Link to="/" className="btn btn-secondary">
          Back to groups
        </Link>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div>
          <Link to="/" className="back-link">
            &larr; All groups
          </Link>
          <h1>{group.name}</h1>
          <p className="muted">Created by {group.created_by_name}</p>
        </div>
      </div>

      <div className="dashboard-grid">
        <section className="card">
          <h2>Members ({group.members.length})</h2>
          <ul className="member-list">
            {group.members.map((member) => (
              <li key={member.id} className="member-item">
                <strong>{member.name}</strong>
                <span className="muted small">{member.email}</span>
              </li>
            ))}
          </ul>

          <hr className="divider" />

          <h3>Add member</h3>
          {memberError && <div className="alert-error">{memberError}</div>}
          <form onSubmit={handleAddMember} className="inline-form">
            <input
              type="email"
              required
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              placeholder="friend@iitr.ac.in"
            />
            <button type="submit" className="btn btn-primary" disabled={adding}>
              {adding ? 'Adding...' : 'Add'}
            </button>
          </form>
        </section>

        <section className="card">
          <h2>Expenses &amp; Settle-Up</h2>
          <p className="muted">
            Expense logging (Equal, Exact, Percentage splits) and the Settle-Up plan will be added in Weeks 2–3.
          </p>
        </section>
      </div>
    </div>
  );
}
