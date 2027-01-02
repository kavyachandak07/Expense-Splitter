
export interface AuthUser {
  id: string
  name: string
  email: string
}

export interface LoginInput {
  email: string
  password: string
}

export interface RegisterInput {
  name: string
  email: string
  password: string
}

export interface LoginResponse {
  success: boolean
  message: string
  data: {
    accessToken: string
    user: AuthUser
  }
}

export interface RegisterResponse {
  success: boolean
  message: string
  data: {
    user: AuthUser
  }
}
