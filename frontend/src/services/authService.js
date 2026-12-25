import apiClient from './apiClient'

/**
 * Auth API client endpoints aligned with FastAPI `/api/v1/auth/*` routes.
 * Kept ready for incremental authentication wiring in the next step.
 */
export const authService = {
  async register(payload) {
    const { data } = await apiClient.post('/auth/register', payload)
    return data
  },

  async login(payload) {
    const { data } = await apiClient.post('/auth/login', payload)
    return data
  },

  async getCurrentUser() {
    const { data } = await apiClient.get('/auth/me')
    return data
  },

  async forgotPassword(payload) {
    const { data } = await apiClient.post('/auth/forgot-password', payload)
    return data
  },

  async resetPassword(payload) {
    const { data } = await apiClient.post('/auth/reset-password', payload)
    return data
  },
}
