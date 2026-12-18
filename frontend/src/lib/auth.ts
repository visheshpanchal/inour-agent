import { API_BASE } from '@/lib/api'
import type { User } from '@/types/auth'

/** Thrown for a non-2xx answer; `message` is the server's `detail` when it sent one. */
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}/auth${path}`, {
    ...init,
    credentials: 'include', // the session lives in an httpOnly cookie
    headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T

  const body = (await res.json().catch(() => null)) as { detail?: unknown } | null
  throw new ApiError(res.status, describe(body?.detail) ?? `Request failed: ${res.status}`)
}

/** FastAPI sends `detail` as a string, or as a list of validation errors. */
function describe(detail: unknown): string | undefined {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] as { loc?: unknown[]; msg?: string }
    const field = first.loc?.at(-1)
    return [typeof field === 'string' ? capitalize(field) : null, first.msg].filter(Boolean).join(': ')
  }
}

const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1)

/** The signed-in user, or null when there is no valid session. */
export async function fetchMe(): Promise<User | null> {
  try {
    return await request<User>('/me')
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null
    throw err
  }
}

export const login = (email: string, password: string) =>
  request<User>('/login', { method: 'POST', body: JSON.stringify({ email, password }) })

export const register = (name: string, email: string, password: string) =>
  request<User>('/register', { method: 'POST', body: JSON.stringify({ name, email, password }) })

export const logout = () => request<void>('/logout', { method: 'POST' })
