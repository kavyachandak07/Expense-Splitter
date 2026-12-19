import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import {
  getGroupById,
  addGroupMember,
  removeGroupMember,
} from '../services/groupService'
import { getExpenses } from '../services/expenseService'

function GroupDetails() {
  const { groupId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [adding, setAdding] = useState(false)
  const [expenses, setExpenses] = useState([])
  const [expensesLoading, setExpensesLoading] = useState(true)
  const [expensesError, setExpensesError] = useState('')

useEffect(() => {
  const loadGroup = async () => {
    try {
      setError('')
      const response = await getGroupById(groupId)
      setGroup(response.group)
      setMembers(response.members)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to fetch group details.')
    } finally {
      setLoading(false)
    }
  }

  loadGroup()
}, [groupId])

useEffect(() => {
  const loadExpenses = async () => {
    try {
      setExpensesError('')
      const response = await getExpenses(groupId)
      setExpenses(response.expenses)
    } catch (err) {
      setExpensesError(
        err.response?.data?.message || 'Unable to fetch expenses.'
      )
    } finally {
      setExpensesLoading(false)
    }
  }

  loadExpenses()
}, [groupId])

  const isCreator = group?.created_by === user?.id

  const handleAddMember = async (event) => {
    event.preventDefault()

    try {
      setAdding(true)
      setError('')
      setSuccess('')

      await addGroupMember(groupId, email.trim())

      setEmail('')
      setSuccess('Member added successfully.')
      const response = await getGroupById(groupId)
      setGroup(response.group)
      setMembers(response.members)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to add member.')
    } finally {
      setAdding(false)
    }
  }

  const handleRemoveMember = async (userId) => {
    if (!window.confirm('Are you sure you want to remove this member?')) {
      return
    }

    try {
      setError('')
      setSuccess('')

      await removeGroupMember(groupId, userId)

      setSuccess('Member removed successfully.')
      const response = await getGroupById(groupId)
      setGroup(response.group)
      setMembers(response.members)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to remove member.')
    }
  }

  if (loading) {
    return <p>Loading group details...</p>
  }

  if (!group) {
    return (
      <div className="dashboard-content">
        <p className="error-message">{error || 'Group not found.'}</p>
        <button onClick={() => navigate('/dashboard')}>
          Back to Dashboard
        </button>
      </div>
    )
  }

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <h1>{group.name}</h1>
          <p>Group ID: {group.id}</p>
        </div>

        <button onClick={() => navigate('/dashboard')}>
          Back to Dashboard
        </button>
      </header>

      <main className="dashboard-content">
        {error && <p className="error-message">{error}</p>}
        {success && <p className="success-message">{success}</p>}

        <section className="groups-section">
          <h2>Group Information</h2>
          <p>Created by: {group.creator_name}</p>
          <p>Members: {members.length}</p>
        </section>

        {isCreator && (
          <section className="create-group-section">
            <h2>Add a Member</h2>

            <form onSubmit={handleAddMember}>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Enter member's email"
                required
              />

              <button type="submit" disabled={adding}>
                {adding ? 'Adding...' : 'Add Member'}
              </button>
            </form>
          </section>
        )}

        <section className="groups-section">
          <h2>Group Members</h2>

          <div className="groups-list">
            {members.map((member) => (
              <div className="group-card" key={member.id}>
                <h3>{member.name}</h3>
                <p>{member.email}</p>

                {member.id === group.created_by && (
                  <p>Group Creator</p>
                )}

                {isCreator && member.id !== group.created_by && (
                  <button
                    onClick={() => handleRemoveMember(member.id)}
                  >
                    Remove Member
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
        <section className="groups-section">
          <h2>Group Expenses</h2>

          {expensesLoading ? (
            <p>Loading expenses...</p>
          ) : expensesError ? (
            <p className="error-message">{expensesError}</p>
          ) : expenses.length === 0 ? (
            <p>No expenses have been added to this group yet.</p>
          ) : (
            <div className="groups-list">
              {expenses.map((expense) => (
                <div className="group-card" key={expense.id}>
                  <h3>{expense.description}</h3>

                  <p>
                    Amount: ₹{(expense.totalAmount / 100).toFixed(2)}
                  </p>

                  <p>
                    Split Type: {expense.splitType}
                  </p>

                  <p>
                    Paid by:{' '}
                    {expense.payers
                      .map((payer) => payer.name)
                      .join(', ')}
                  </p>

                  <p>
                    Participants: {expense.splits.length}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

      </main>
    </div>
  )
}

export default GroupDetails