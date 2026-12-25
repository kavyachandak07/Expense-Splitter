import apiClient from './apiClient'

/**
 * Group management API client aligned with FastAPI `/api/v1/groups/*` routes.
 * Prepared for connecting group screens incrementally.
 */
export const groupService = {
  async listGroups() {
    const { data } = await apiClient.get('/groups/')
    return data
  },

  async getGroup(groupId) {
    const { data } = await apiClient.get(`/groups/${groupId}`)
    return data
  },

  async createGroup(payload) {
    const { data } = await apiClient.post('/groups/', payload)
    return data
  },

  async updateGroup(groupId, payload) {
    const { data } = await apiClient.patch(`/groups/${groupId}`, payload)
    return data
  },

  async deleteGroup(groupId) {
    await apiClient.delete(`/groups/${groupId}`)
  },

  async addMember(groupId, payload) {
    const { data } = await apiClient.post(`/groups/${groupId}/members`, payload)
    return data
  },

  async removeMember(groupId, userId) {
    await apiClient.delete(`/groups/${groupId}/members/${userId}`)
  },
}
