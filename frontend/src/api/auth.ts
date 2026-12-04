import type { TokenResponse, UserResponse } from '../types/api'
import { API, logoutSession } from './client'

export interface LoginInput {
  username: string
  password: string
}

export interface RegisterInput {
  username: string
  email: string
  password: string
}

export async function login(input: LoginInput): Promise<TokenResponse> {
  const form = new FormData()
  form.append('username', input.username)
  form.append('password', input.password)
  const res = await API.post<TokenResponse>('/auth/login', form)
  return res.data
}

export async function register(input: RegisterInput): Promise<UserResponse> {
  const res = await API.post<UserResponse>('/auth/register', input)
  return res.data
}

export { logoutSession }
