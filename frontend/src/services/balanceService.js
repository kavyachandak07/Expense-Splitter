import apiClient from './apiClient'

/**
 * Balance & debt simplification API client aligned with FastAPI
 * `/api/v1/groups/{groupId}/balances*` and `/debts` routes.
 */
export const balanceService = {
  async getGroupBalances(groupId) {
    const { data } = await apiClient.get(`/groups/${groupId}/balances`)
    return data
  },

  async getMyGroupBalance(groupId) {
    const { data } = await apiClient.get(`/groups/${groupId}/balances/me`)
    return data
  },

  async getGroupDebts(groupId) {
    const { data } = await apiClient.get(`/groups/${groupId}/debts`)
    return data
  },
}
