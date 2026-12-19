import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { getGroups, createGroup } from '../services/groupService'

function Dashboard() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [groups, setGroups] = useState([])
  const [groupName, setGroupName] = useState('')
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

useEffect(() => {
  const loadGroups = async () => {
    try {
      setError('')
      const response = await getGroups()
      setGroups(response.groups)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to fetch groups.')
    } finally {
      setLoading(false)
    }
  }

  loadGroups()
}, [])

  const handleCreateGroup = async (event) => {
    event.preventDefault()

    if (!groupName.trim()) {
      setError('Group name is required.')
      return
    }

    try {
      setCreating(true)
      setError('')
      setSuccess('')

      const response = await createGroup(groupName.trim())

      setGroups((prev) => [response.group, ...prev])
      setGroupName('')
      setSuccess('Group created successfully.')
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to create group.'
      )
    } finally {
      setCreating(false)
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <h1>Expense Splitter</h1>
          <p>Welcome, {user?.name}!</p>
        </div>

        <button onClick={handleLogout}>Logout</button>
      </header>

      <main className="dashboard-content">
        <section className="create-group-section">
          <h2>Create a Group</h2>

          <form onSubmit={handleCreateGroup}>
            <input
              type="text"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="Enter group name"
              maxLength={100}
              required
            />

            <button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create Group'}
            </button>
          </form>
        </section>

        {error && <p className="error-message">{error}</p>}
        {success && <p className="success-message">{success}</p>}

        <section className="groups-section">
          <h2>Your Groups</h2>

          {loading ? (
            <p>Loading groups...</p>
          ) : groups.length === 0 ? (
            <p>You haven't joined any groups yet.</p>
          ) : (
            <div className="groups-list">
              {groups.map((group) => (
                <div className="group-card" key={group.id}>
                  <h3>{group.name}</h3>
                  <p>Group ID: {group.id}</p>

                  <button
                    onClick={() => navigate(`/groups/${group.id}`)}
                  >
                    View Group
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}

export default Dashboard