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

export const updateExpense = async (groupId, expenseId, expenseData) => {
  const response = await api.put(
    `/groups/${groupId}/expenses/${expenseId}`,
    expenseData
  )
  return response.data
}

export const deleteExpense = async (groupId, expenseId) => {
  const response = await api.delete(
    `/groups/${groupId}/expenses/${expenseId}`
  )
  return response.data
}