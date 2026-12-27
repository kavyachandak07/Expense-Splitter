import apiClient from './apiClient'

/**
 * Settlement management API client aligned with FastAPI
 * `/api/v1/groups/{groupId}/settlements` and `/api/v1/settlements/{id}` routes.
 */
export const settlementService = {
  async listGroupSettlements(groupId, { status = '', page = 1, pageSize = 20 } = {}) {
    const params = { page, page_size: pageSize }
    if (status) {
      params.status = status
    }
    const { data } = await apiClient.get(`/groups/${groupId}/settlements`, { params })
    return data
  },

  async getSettlement(settlementId) {
    const { data } = await apiClient.get(`/settlements/${settlementId}`)
    return data
  },

  async createSettlement(groupId, payload) {
    const { data } = await apiClient.post(`/groups/${groupId}/settlements`, payload)
    return data
  },

  async updateSettlement(settlementId, payload) {
    const { data } = await apiClient.patch(`/settlements/${settlementId}`, payload)
    return data
  },
}
