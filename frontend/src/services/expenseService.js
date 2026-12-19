import api from './api'

export const getExpenses = async (groupId) => {
  const response = await api.get(`/groups/${groupId}/expenses`)
  return response.data
}

export const createExpense = async (groupId, expenseData) => {
  const response = await api.post(
    `/groups/${groupId}/expenses`,
    expenseData
  )
  return response.data
}