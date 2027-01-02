
import { apiRequest } from './api'
import type {
  LoginInput,
  LoginResponse,
  RegisterInput,
  RegisterResponse,
} from '../types/auth'

export function registerUser(input: RegisterInput) {
  return apiRequest<RegisterResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function verifyUserEmail(token: string) {
  return apiRequest<{ success: boolean; message: string }>(
    '/auth/verify-email',
    {
      method: 'POST',
      body: JSON.stringify({ token }),
    },
  )
}

export function loginUser(input: LoginInput) {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
