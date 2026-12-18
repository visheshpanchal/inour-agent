import { createContext } from 'react'
import type { User } from '@/types/auth'

export interface Auth {
  /** undefined while the session is being checked, null when signed out. */
  user: User | null | undefined
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

export const AuthContext = createContext<Auth | null>(null)

/** Fired (on window) when an API call is rejected with 401, e.g. the session expired. */
export const UNAUTHORIZED_EVENT = 'auth:unauthorized'
