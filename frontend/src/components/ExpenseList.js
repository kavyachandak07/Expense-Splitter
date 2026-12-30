import React from 'react';
import { formatPaise } from '../utils/money';

export default function ExpenseList({ expenses, loading, onEdit, onDelete }) {
  return (
    <div className="card">
      <h3>Expense History ({expenses.length})</h3>

      {loading ? (
        <p className="muted">Loading expenses...</p>
      ) : expenses.length === 0 ? (
        <p className="muted">No expenses recorded yet. Add the first shared expense above.</p>
      ) : (
        <div className="expense-list">
          {expenses.map((expense) => (
            <div key={expense.id} className="expense-item">
              <div className="expense-main">
                <div>
                  <strong>{expense.description}</strong>
                  <div className="muted">
                    Paid by <strong>{expense.paid_by_name}</strong> · {expense.expense_date} ·{' '}
                    <span className="badge">{expense.split_type}</span>
                  </div>
                </div>
                <div className="expense-right">
                  <strong className="expense-amount">{formatPaise(expense.amount_paise)}</strong>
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
                      onClick={() => onDelete(expense)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>

              <div className="split-chips">
                {expense.splits.map((s) => (
                  <span key={s.user_id} className="split-chip">
                    {s.user_name}: {formatPaise(s.share_paise)}
                    {s.percentage_bps !== null ? ` (${(s.percentage_bps / 100).toFixed(2)}%)` : ''}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
