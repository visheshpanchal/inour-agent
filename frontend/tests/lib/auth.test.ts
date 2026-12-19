import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '@/hooks/useAuth'
import { jsonResponse, TEST_USER } from '@tests/helpers/sse'
import { ApiError, fetchMe, login, logout } from '@/lib/auth'

afterEach(() => vi.unstubAllGlobals())

const stub = (res: () => Response) => {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => res())
  vi.stubGlobal('fetch', fn)
  return fn
}

describe('auth api', () => {
  it('fetchMe returns the user, or null without a session', async () => {
    stub(() => jsonResponse(TEST_USER))
    expect(await fetchMe()).toEqual(TEST_USER)
    stub(() => jsonResponse({ detail: 'Not authenticated' }, 401))
    expect(await fetchMe()).toBeNull()
  })

  it('fetchMe rethrows other errors', async () => {
    stub(() => jsonResponse({ detail: 'down' }, 503))
    await expect(fetchMe()).rejects.toMatchObject({ status: 503, message: 'down' })
  })

  it('sends JSON with the session cookie', async () => {
    const fetch = stub(() => jsonResponse(TEST_USER))
    await login('a@b.co', 'pw')
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'a@b.co', password: 'pw' }),
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    })
  })

  it('logout resolves on 204 with no body', async () => {
    const fetch = stub(() => jsonResponse(null, 204))
    await expect(logout()).resolves.toBeUndefined()
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include', headers: undefined })
  })

  it('falls back to a generic message when the error body is not JSON', async () => {
    stub(() => new Response('<html>Bad gateway</html>', { status: 502 }))
    const err = await login('a@b.co', 'pw').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 502, message: 'Request failed: 502' })
  })

  it('formats validation errors without a field name', async () => {
    stub(() => jsonResponse({ detail: [{ loc: [], msg: 'Bad input' }] }, 422))
    await expect(login('a@b.co', 'pw')).rejects.toThrow(/^Bad input$/)
  })
})

describe('useAuth', () => {
  it('throws outside <AuthProvider>', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useAuth())).toThrow('useAuth must be used inside <AuthProvider>')
  })
})
