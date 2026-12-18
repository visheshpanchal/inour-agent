import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as api from '@/lib/auth'
import type { User } from '@/types/auth'
import { AuthContext, UNAUTHORIZED_EVENT, type Auth } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    api
      .fetchMe()
      .catch(() => null) // backend unreachable: show the sign-in page rather than hang
      .then((me) => !cancelled && setUser(me))

    const signedOut = () => setUser(null)
    window.addEventListener(UNAUTHORIZED_EVENT, signedOut)
    return () => {
      cancelled = true
      window.removeEventListener(UNAUTHORIZED_EVENT, signedOut)
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    setUser(await api.login(email, password))
  }, [])

  const register = useCallback(async (name: string, email: string, password: string) => {
    setUser(await api.register(name, email, password))
  }, [])

  const logout = useCallback(async () => {
    // Sign out locally even if the request fails (e.g. the backend is down).
    await api.logout().catch(() => {})
    setUser(null)
  }, [])

  const value = useMemo<Auth>(() => ({ user, login, register, logout }), [user, login, register, logout])
  return <AuthContext value={value}>{children}</AuthContext>
}
