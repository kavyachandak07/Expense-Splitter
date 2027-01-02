function cell(value) {
  const text = String(value)
  const prefix = /^\s*[=+\-@]|^[\t\r\n]/.test(text) ? "'" : ''
  return '"' + prefix + text.replaceAll('"', '""') + '"'
}

function rupees(paise) {
  return Math.floor(paise / 100) + '.' + String(paise % 100).padStart(2, '0')
}

export function expenseCsv(expenses, groups) {
  const rows = ['Date (IST),Group,Description,Paid by,Amount (INR),Split method,Shares (INR)']
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' })
  for (const expense of expenses) {
    const group = groups.find(g => g.id === expense.group_id)
    const label = id => group?.group_members.find(m => m.user_id === id)?.label || 'Former member ' + id.slice(0, 6)
    const shares = expense.splits.map(s => label(s.user_id) + ': ' + rupees(s.amount_paise))
    rows.push([date.format(new Date(expense.created_at)), group?.name ?? '', expense.description,
      label(expense.paid_by), rupees(expense.amount_paise), expense.split_type, shares.join('; ')]
      .map(cell).join(','))
  }
  return rows.join('\r\n') + '\r\n'
}

export function downloadExpenses(expenses, groups) {
  const file = new Blob(['\uFEFF', expenseCsv(expenses, groups)], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'expenses.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
