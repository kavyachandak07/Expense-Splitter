import axios from 'axios'
import { API_CONFIG } from '../utils/constants'
import { tokenStorage } from '../utils/storage'

const apiBaseUrl = `${API_CONFIG.BASE_URL}${API_CONFIG.V1_PREFIX}`

let unauthorizedHandler = null

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null
}

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: API_CONFIG.TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
})

apiClient.interceptors.request.use(
  (config) => {
    const token = tokenStorage.getAccessToken()
    if (token) {
      config.headers = config.headers || {}
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error),
)

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = error.config?.url || ''
    const isAuthAttempt =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/forgot-password') ||
      requestUrl.includes('/auth/reset-password')

    if (error.response?.status === 401 && !isAuthAttempt) {
      tokenStorage.clearAccessToken()
      if (unauthorizedHandler) {
        unauthorizedHandler()
      }
    }
    return Promise.reject(error)
  },
)

export default apiClient
