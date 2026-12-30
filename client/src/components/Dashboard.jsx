
import { useEffect, useState } from 'react'
import AddExpense from './addExpense'
import ExpenseHistory from './ExpenseHistory'

function Dashboard({ user, onLogout }) {
  const [groupName, setGroupName] = useState('')
  const [groups, setGroups] = useState([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [historyGroupId, setHistoryGroupId] = useState('')
  const [settlementGroupId, setSettlementGroupId] = useState('')
  const [settlementData, setSettlementData] = useState(null)
  const [settlementError, setSettlementError] = useState('')
  const [settlementMessage, setSettlementMessage] = useState('')

  // Add Member states
  const [memberGroupId, setMemberGroupId] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberLoading, setMemberLoading] = useState(false)
  const [memberMessage, setMemberMessage] = useState('')
  const [memberError, setMemberError] = useState('')
  const [memberRefresh, setMemberRefresh] = useState(0)

  const token = localStorage.getItem('token')

  const fetchGroups = async () => {
    try {
      const response = await fetch('http://localhost:5001/api/groups', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Could not fetch groups.')
      }

      setGroups(data.groups || [])
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    fetchGroups()
  }, [])

  const handleCreateGroup = async (e) => {
    e.preventDefault()
    setMessage('')
    setError('')
    setLoading(true)

    try {
      const response = await fetch('http://localhost:5001/api/groups', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ group_name: groupName })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Could not create group.')
      }

      setMessage('Group created successfully!')
      setGroupName('')
      await fetchGroups()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Add an existing registered user to a group
  const handleAddMember = async (e) => {
    e.preventDefault()
    setMemberMessage('')
    setMemberError('')

    if (!memberGroupId || !memberEmail.trim()) {
      setMemberError('Select a group and enter an email address.')
      return
    }

    setMemberLoading(true)

    try {
      const response = await fetch(
        `http://localhost:5001/api/groups/${memberGroupId}/members`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            email: memberEmail.trim()
          })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Could not add member.')
      }

      setMemberMessage(`${data.member.name} added successfully!`)
      setMemberEmail('')

      // Refresh AddExpense so the new member appears in its participant list
      setMemberRefresh(prev => prev + 1)
    } catch (err) {
      setMemberError(err.message)
    } finally {
      setMemberLoading(false)
    }
  }

  const fetchSettlements = async (groupId) => {
    setSettlementError('')
    setSettlementMessage('')
    setSettlementData(null)

    try {
      const response = await fetch(
        `http://localhost:5001/api/groups/${groupId}/settlements`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Could not fetch settlements.')
      }

      setSettlementData(data)
    } catch (err) {
      setSettlementError(err.message)
    }
  }

  const handleRecordSettlement = async (settlement) => {
    setSettlementError('')
    setSettlementMessage('')

    try {
      const response = await fetch(
        `http://localhost:5001/api/groups/${settlementGroupId}/settlements`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(settlement)
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Could not record settlement.')
      }

      setSettlementMessage('Payment recorded successfully!')
      await fetchSettlements(settlementGroupId)
    } catch (err) {
      setSettlementError(err.message)
    }
  }

  return (
    <div className="dashboard-container">
      <h2>Welcome, {user?.name}!</h2>
      <p>Manage your groups and shared expenses.</p>

      <button onClick={onLogout}>Logout</button>

      <section className="create-group-section">
        <h3>Create a New Group</h3>

        <form onSubmit={handleCreateGroup}>
          <input
            type="text"
            placeholder="Enter group name"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? 'Creating...' : 'Create Group'}
          </button>
        </form>
      </section>

      {message && <p>{message}</p>}
      {error && <p className="error-message">{error}</p>}

      <section className="groups-section">
        <h3>Your Groups</h3>

        {groups.length === 0 ? (
          <p>You haven't created any groups yet.</p>
        ) : (
          groups.map((group) => (
            <div key={group.group_id} className="group-card">
              <h4>{group.group_name}</h4>
            </div>
          ))
        )}
      </section>

      {/* Add Member */}
      <section className="add-member-section">
        <h3>Add a Group Member</h3>
        <p>Enter the email address of someone already registered on the app.</p>

        <form onSubmit={handleAddMember}>
          <select
            value={memberGroupId}
            onChange={(e) => setMemberGroupId(e.target.value)}
            required
          >
            <option value="">Select a group</option>

            {groups.map((group) => (
              <option key={group.group_id} value={group.group_id}>
                {group.group_name}
              </option>
            ))}
          </select>

          <input
            type="email"
            placeholder="Enter registered user's email"
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            required
          />

          <button type="submit" disabled={memberLoading || groups.length === 0}>
            {memberLoading ? 'Adding...' : 'Add Member'}
          </button>
        </form>

        {memberMessage && <p>{memberMessage}</p>}
        {memberError && <p className="error-message">{memberError}</p>}
      </section>

      {groups.length > 0 && (
        <AddExpense
          key={memberRefresh}
          groups={groups}
          onExpenseAdded={fetchGroups}
        />
      )}

      <section>
        <h3>View Group Expenses</h3>

        <select
          value={historyGroupId}
          onChange={(e) => setHistoryGroupId(e.target.value)}
        >
          <option value="">Select a group</option>

          {groups.map((group) => (
            <option key={group.group_id} value={group.group_id}>
              {group.group_name}
            </option>
          ))}
        </select>

        {historyGroupId && (
          <ExpenseHistory
            groupId={Number(historyGroupId)}
            onExpenseChanged={fetchGroups}
          />
        )}
      </section>

      <section className="settlements-section">
        <h3>Settle Up</h3>

        <select
          value={settlementGroupId}
          onChange={(e) => {
            const groupId = e.target.value
            setSettlementGroupId(groupId)

            if (groupId) {
              fetchSettlements(groupId)
            } else {
              setSettlementData(null)
            }
          }}
        >
          <option value="">Select a group</option>

          {groups.map((group) => (
            <option key={group.group_id} value={group.group_id}>
              {group.group_name}
            </option>
          ))}
        </select>

        {settlementError && (
          <p className="error-message">{settlementError}</p>
        )}

        {settlementMessage && <p>{settlementMessage}</p>}

        {settlementData && (
          <div>
            <h4>Suggested Payments</h4>

            {settlementData.settlements.length === 0 ? (
              <p>All settled up! No pending payments.</p>
            ) : (
              settlementData.settlements.map((settlement, index) => {
                const payer = settlementData.balances.find(
                  person => person.user_id === settlement.from_user_id
                )

                const receiver = settlementData.balances.find(
                  person => person.user_id === settlement.to_user_id
                )

                return (
                  <div key={index} className="settlement-card">
                    <p>
                      <strong>{payer?.name}</strong> pays{' '}
                      <strong>{receiver?.name}</strong>
                    </p>

                    <p>
                      ₹{(settlement.amount_paise / 100).toFixed(2)}
                    </p>

                    <button onClick={() => handleRecordSettlement(settlement)}>
                      Record Settlement
                    </button>
                  </div>
                )
              })
            )}
          </div>
        )}
      </section>
    </div>
  )
}

export default Dashboard
