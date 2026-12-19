import { UNAUTHORIZED_EVENT } from '@/auth/context'
import { API_BASE } from '@/lib/api'

/** Thrown for a non-2xx answer; `message` is the server's `detail` when it sent one. */
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface Options extends RequestInit {
  /** Fire UNAUTHORIZED_EVENT on a 401, so the app returns to sign-in. Default true. */
  signOutOn401?: boolean
}

/** JSON request to the backend, with the session cookie. */
export async function request<T>(path: string, { signOutOn401 = true, ...init }: Options = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include', // the session lives in an httpOnly cookie
    headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T

  if (res.status === 401 && signOutOn401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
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
