import { vi } from 'vitest'

/** Format one SSE frame, the way the backend sends it. */
export const sse = (event: string, data: unknown) =>
  `event: ${event}\r\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\r\n\r\n`

/** A streaming Response whose body yields `chunks` one read at a time. */
export function sseResponse(chunks: string[], init: ResponseInit = {}) {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c))
      controller.close()
    },
  })
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    ...init,
  })
}

export const TEST_USER = {
  id: 'u1',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  created_at: '2026-01-01T00:00:00Z',
}

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

/**
 * Stub global fetch to answer with the given SSE chunks.
 * The session check (GET /api/v1/auth/me) answers with TEST_USER, so the app starts signed in.
 */
export function mockFetch(chunks: string[], init?: ResponseInit) {
  const fn = vi.fn(async (url: string, _init?: RequestInit) =>
    url.endsWith('/api/v1/auth/me') ? jsonResponse(TEST_USER) : sseResponse(chunks, init),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}
