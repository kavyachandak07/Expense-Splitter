import { useState } from 'react'
import { createGroup } from './api'

export default function GroupsView({
  user,
  token,
  groups,
  error,
  onGroupCreated,
  onSelectGroup,
  onLogout,
  onUnauthorized,
}) {
  const [groupName, setGroupName] = useState('')
  const [formError, setFormError] = useState('')
  const [creating, setCreating] = useState(false)

  async function handleCreateGroup(e) {
    e.preventDefault()
    if (creating) return

    const trimmedName = groupName.trim()
    if (!trimmedName) {
      setFormError('Group name cannot be blank.')
      return
    }

    setFormError('')
    setCreating(true)

    try {
      const created = await createGroup(trimmedName, token)
      onGroupCreated(created)
      setGroupName('')
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized()
        return
      }
      setFormError(err.message || 'Could not create group.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="stack-lg">
      <section className="card row-between">
        <div>
          <p className="user-name">{user.name}</p>
          <p className="muted">{user.email}</p>
        </div>
        <button type="button" className="secondary-btn" onClick={onLogout}>
          Log Out
        </button>
      </section>

      <section className="card stack">
        <h2>Create Group</h2>
        {formError ? (
          <p className="error" role="alert">
            {formError}
          </p>
        ) : null}
        <form onSubmit={handleCreateGroup} className="inline-form">
          <input
            type="text"
            aria-label="Group name"
            placeholder="e.g., Bhawan Trip"
            maxLength={100}
            value={groupName}
            onChange={(e) => {
              setGroupName(e.target.value)
              if (formError) setFormError('')
            }}
            disabled={creating}
          />
          <button type="submit" className="primary-btn" disabled={creating}>
            {creating ? 'Creating...' : 'Create'}
          </button>
        </form>
      </section>

      <section className="card stack">
        <h2>My Groups</h2>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}

        {groups.length === 0 ? (
          <p className="muted">No groups yet</p>
        ) : (
          <ul className="group-list">
            {groups.map((group) => (
              <li key={group.id}>
                <button
                  type="button"
                  className="group-btn"
                  onClick={() => onSelectGroup(group)}
                >
                  <span>{group.name}</span>
                  <span className="hint">Open →</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
