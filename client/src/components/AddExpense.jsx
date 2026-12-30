
import { useEffect, useState } from 'react'

function AddExpense({ groups, onExpenseAdded }) {
  const [groupId, setGroupId] = useState('')
  const [members, setMembers] = useState([])
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [splitType, setSplitType] = useState('equal')
  const [selectedUsers, setSelectedUsers] = useState([])
  const [splitValues, setSplitValues] = useState({})
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const token = localStorage.getItem('token')

  // Convert rupees into integer paise without floating-point errors
  const rupeesToPaise = (value) => {
    if (!/^\d+(\.\d{1,2})?$/.test(value)) {
      throw new Error('Enter a valid amount with up to 2 decimal places.')
    }

    const [rupees, paise = ''] = value.split('.')
    return Number(rupees) * 100 + Number(paise.padEnd(2, '0'))
  }

  // Fetch members whenever the selected group changes
  useEffect(() => {
    const fetchMembers = async () => {
      setMembers([])
      setSelectedUsers([])
      setSplitValues({})
      setError('')

      if (!groupId) return

      try {
        const response = await fetch(
          `http://localhost:5001/api/groups/${groupId}/members`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        )

        const data = await response.json()

        if (!response.ok) {
          throw new Error(data.message || 'Could not fetch group members.')
        }

        setMembers(data.members || [])
      } catch (err) {
        setError(err.message)
      }
    }

    fetchMembers()
  }, [groupId, token])

  const handleUserSelection = (userId) => {
    setSelectedUsers(previous =>
      previous.includes(userId)
        ? previous.filter(id => id !== userId)
        : [...previous, userId]
    )
  }

  const handleSplitValueChange = (userId, value) => {
    setSplitValues(previous => ({
      ...previous,
      [userId]: value
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')

    try {
      if (!groupId) {
        throw new Error('Please select a group.')
      }

      if (selectedUsers.length === 0) {
        throw new Error('Please select at least one participant.')
      }

      const amountPaise = rupeesToPaise(amount)

      const splits = selectedUsers.map(userId => {
        if (splitType === 'exact') {
          return {
            user_id: userId,
            amount_owed_paise: rupeesToPaise(splitValues[userId] || '')
          }
        }

        if (splitType === 'percentage') {
          return {
            user_id: userId,
            percentage: Number(splitValues[userId])
          }
        }

        return { user_id: userId }
      })

      setLoading(true)

      const response = await fetch(
        'http://localhost:5001/api/expenses',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            group_id: Number(groupId),
            description,
            amount_paise: amountPaise,
            split_type: splitType,
            splits
          })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Could not add expense.')
      }

      setMessage('Expense added successfully!')
      setDescription('')
      setAmount('')
      setSelectedUsers([])
      setSplitValues({})
      onExpenseAdded?.(Number(groupId))

    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="add-expense-section">
      <h2>Add an Expense</h2>

      <form onSubmit={handleSubmit}>
        <label>Choose Group</label>

        <select
          value={groupId}
          onChange={e => setGroupId(e.target.value)}
          required
        >
          <option value="">Select a group</option>
          {groups.map(group => (
            <option key={group.group_id} value={group.group_id}>
              {group.group_name}
            </option>
          ))}
        </select>

        <label>Expense Description</label>
        <input
          type="text"
          placeholder="e.g. Dinner, Cab, Groceries"
          value={description}
          onChange={e => setDescription(e.target.value)}
          required
        />

        <label>Amount (₹)</label>
        <input
          type="number"
          min="0.01"
          step="0.01"
          placeholder="Enter total amount"
          value={amount}
          onChange={e => setAmount(e.target.value)}
          required
        />

        <label>Split Method</label>
        <select
          value={splitType}
          onChange={e => {
            setSplitType(e.target.value)
            setSplitValues({})
          }}
        >
          <option value="equal">Equal Split</option>
          <option value="exact">Exact Amounts</option>
          <option value="percentage">Percentage</option>
        </select>

        <h3>Select Participants</h3>

        {members.map(member => (
          <div key={member.user_id}>
            <label>
              <input
                type="checkbox"
                checked={selectedUsers.includes(member.user_id)}
                onChange={() => handleUserSelection(member.user_id)}
              />
              {member.name}
            </label>

            {selectedUsers.includes(member.user_id) &&
              splitType !== 'equal' && (
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder={
                    splitType === 'exact'
                      ? 'Amount in ₹'
                      : 'Percentage'
                  }
                  value={splitValues[member.user_id] ?? ''}
                  onChange={e =>
                    handleSplitValueChange(member.user_id, e.target.value)
                  }
                  required
                />
              )}
          </div>
        ))}

        {error && <p className="error-message">{error}</p>}
        {message && <p>{message}</p>}

        <button type="submit" disabled={loading}>
          {loading ? 'Saving...' : 'Add Expense'}
        </button>
      </form>
    </section>
  )
}
export default AddExpense