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
      setError(err.response?.data?.message || 'Unable to create group.')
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
        <div className="dashboard-brand">
          <div className="dashboard-brand-icon">E</div>
          <span>Expense Splitter</span>
        </div>

        <div className="dashboard-user">
          <span className="dashboard-user-name">{user?.name}</span>
          <button onClick={handleLogout}>Logout</button>
        </div>
      </header>

      <main className="dashboard-content">
        <section className="dashboard-welcome">
          <div>
            <p className="dashboard-eyebrow">YOUR DASHBOARD</p>
            <h1>Welcome back, {user?.name?.split(' ')[0]}.</h1>
            <p className="dashboard-subtitle">
              Keep track of shared expenses and manage your groups in one place.
            </p>
          </div>

          <div className="dashboard-group-count">
            <span>{groups.length}</span>
            <p>{groups.length === 1 ? 'Active Group' : 'Active Groups'}</p>
          </div>
        </section>

        <section className="create-group-section dashboard-create-card">
          <div className="dashboard-section-heading">
            <div>
              <p className="dashboard-eyebrow">GET STARTED</p>
              <h2>Create a new group</h2>
              <p>Start splitting expenses with friends, roommates or teammates.</p>
            </div>
          </div>

          <form onSubmit={handleCreateGroup}>
            <input
              type="text"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="e.g. Room 204, Goa Trip..."
              maxLength={100}
              required
              aria-label="Group name"
            />

            <button type="submit" disabled={creating}>
              {creating ? 'Creating...' : '+ Create Group'}
            </button>
          </form>

          {error && <p className="error-message">{error}</p>}
          {success && <p className="success-message">{success}</p>}
        </section>

        <section className="groups-section dashboard-groups">
          <div className="dashboard-section-heading">
            <div>
              <p className="dashboard-eyebrow">YOUR SPACES</p>
              <h2>Your Groups</h2>
              <p>All your shared expense groups in one place.</p>
            </div>

            <span className="dashboard-groups-count">
              {groups.length} {groups.length === 1 ? 'group' : 'groups'}
            </span>
          </div>

          {loading ? (
            <div className="dashboard-empty-state">
              <p>Loading your groups...</p>
            </div>
          ) : groups.length === 0 ? (
            <div className="dashboard-empty-state">
              <div className="dashboard-empty-icon">+</div>
              <h3>No groups yet</h3>
              <p>
                Create your first group to start tracking shared expenses.
              </p>
            </div>
          ) : (
            <div className="groups-list">
              {groups.map((group) => (
                <article className="group-card" key={group.id}>
                  <div className="group-card-icon">
                    {group.name.charAt(0).toUpperCase()}
                  </div>

                  <div className="group-card-content">
                    <h3>{group.name}</h3>
                    <p>Group #{group.id}</p>
                  </div>

                  <button
                    onClick={() => navigate(`/groups/${group.id}`)}
                    aria-label={`View ${group.name}`}
                  >
                    View Group →
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}

export default Dashboard