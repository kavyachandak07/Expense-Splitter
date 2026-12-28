import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { groupApi } from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function GroupDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    groupApi
      .getById(id)
      .then((data) => setGroup(data.group))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  const handleAddMember = async (e) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setAdding(true);
    try {
      const data = await groupApi.addMember(id, memberEmail);
      setGroup((prev) => ({ ...prev, members: data.members }));
      setFeedback(data.message);
      setMemberEmail('');
    } catch (err) {
      setError(err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveMember = async (targetUserId) => {
    setError('');
    setFeedback('');
    try {
      const data = await groupApi.removeMember(id, targetUserId);
      if (targetUserId === user.id) {
        navigate('/dashboard');
        return;
      }
      setGroup((prev) => ({ ...prev, members: data.members }));
      setFeedback(data.message);
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="container">
        <p className="muted">Loading group...</p>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="container">
        <div className="alert alert-error">{error || 'Group not found.'}</div>
        <Link to="/dashboard" className="btn btn-secondary">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const isAdmin = group.my_role === 'ADMIN';

  return (
    <div className="container">
      <p style={{ marginBottom: '1rem' }}>
        <Link to="/dashboard">← Back to Dashboard</Link>
      </p>

      <div className="card">
        <h2>{group.name}</h2>
        {group.description && <p className="muted">{group.description}</p>}
        <span className="badge">Your Role: {group.my_role}</span>
      </div>

      <div className="card">
        <h3>Add Member</h3>
        <p className="muted">Enter the email address of a registered user.</p>

        {error && <div className="alert alert-error">{error}</div>}
        {feedback && <div className="alert alert-success">{feedback}</div>}

        <form onSubmit={handleAddMember} className="inline-form">
          <input
            type="email"
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            placeholder="friend@example.com"
            required
          />
          <button type="submit" className="btn btn-primary" disabled={adding}>
            {adding ? 'Adding...' : 'Add Member'}
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Members ({group.members.length})</h3>
        {group.members.map((member) => {
          const isSelf = member.id === user.id;
          const canRemove = isAdmin || isSelf;
          return (
            <div key={member.id} className="member-row">
              <div>
                <strong>
                  {member.name} {isSelf ? '(You)' : ''}
                </strong>
                <div className="muted">{member.email}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span className="badge">{member.role}</span>
                {canRemove && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => handleRemoveMember(member.id)}
                  >
                    {isSelf ? 'Leave' : 'Remove'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>Expenses & Settle-Up</h3>
        <p className="muted">
          Expense splitting (equal, exact, percentage) and greedy settle-up are scheduled for Weeks 2–3.
        </p>
      </div>
    </div>
  );
}
