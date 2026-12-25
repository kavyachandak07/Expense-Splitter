import { useState } from 'react';
import { formatPaise } from '../utils/currency';

export default function ExpenseList({ expenses, onEdit, onDelete }) {
  const [deletingId, setDeletingId] = useState(null);

  async function handleDelete(expenseId) {
    setDeletingId(expenseId);
    try {
      await onDelete(expenseId);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="card">
      <h2>Expense history ({expenses.length})</h2>

      {expenses.length === 0 ? (
        <p className="muted">No expenses logged yet. Add the first one!</p>
      ) : (
        <ul className="expense-list">
          {expenses.map((expense) => (
            <li key={expense.id} className="expense-item">
              <div className="expense-header">
                <div>
                  <strong>{expense.description}</strong>
                  <div className="muted small">
                    Paid by {expense.paid_by_name} &middot;{' '}
                    {new Date(expense.created_at).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </div>
                </div>

                <div className="expense-right">
                  <strong>{formatPaise(expense.amount_paise)}</strong>
                  <span className="badge">{expense.split_type}</span>
                </div>
              </div>

              <div className="expense-splits small muted">
                {expense.splits.map((split) => (
                  <span key={split.id} className="split-chip">
                    {split.user_name}: {formatPaise(split.amount_paise)}
                    {split.percentage !== null ? ` (${split.percentage}%)` : ''}
                  </span>
                ))}
              </div>

              <div className="expense-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onEdit(expense)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={deletingId === expense.id}
                  onClick={() => handleDelete(expense.id)}
                >
                  {deletingId === expense.id ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
