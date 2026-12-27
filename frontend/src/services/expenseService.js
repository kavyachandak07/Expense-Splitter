import apiClient from './apiClient'

/**
 * Expense management API client aligned with FastAPI `/api/v1/expenses/*`
 * and `/api/v1/groups/{groupId}/expenses` routes.
 */
export const expenseService = {
  async listCategories() {
    const { data } = await apiClient.get('/expenses/categories')
    return data
  },

  async listGroupExpenses(groupId, { page = 1, pageSize = 20, categoryId = null } = {}) {
    const params = { page, page_size: pageSize }
    if (categoryId) {
      params.category_id = categoryId
    }
    const { data } = await apiClient.get(`/groups/${groupId}/expenses`, { params })
    return data
  },

  async getExpense(expenseId) {
    const { data } = await apiClient.get(`/expenses/${expenseId}`)
    return data
  },

  async createExpense(groupId, payload) {
    const { data } = await apiClient.post(`/groups/${groupId}/expenses`, payload)
    return data
  },

  async updateExpense(expenseId, payload) {
    const { data } = await apiClient.patch(`/expenses/${expenseId}`, payload)
    return data
  },

  async deleteExpense(expenseId) {
    await apiClient.delete(`/expenses/${expenseId}`)
  },
}
