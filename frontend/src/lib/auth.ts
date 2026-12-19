import { ApiError, request } from '@/lib/http'
import type { User } from '@/types/auth'

export { ApiError }

// Auth calls never fire the global sign-out event: a 401 here is an expected answer.
const auth = <T>(path: string, init: RequestInit = {}) =>
  request<T>(`/auth${path}`, { ...init, signOutOn401: false })

/** The signed-in user, or null when there is no valid session. */
export async function fetchMe(): Promise<User | null> {
  try {
    return await auth<User>('/me')
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null
    throw err
  }
}

export const login = (email: string, password: string) =>
  auth<User>('/login', { method: 'POST', body: JSON.stringify({ email, password }) })

export const register = (name: string, email: string, password: string) =>
  auth<User>('/register', { method: 'POST', body: JSON.stringify({ name, email, password }) })

export const logout = () => auth<void>('/logout', { method: 'POST' })
