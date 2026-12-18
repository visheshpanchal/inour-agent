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

/** Stub global fetch to answer with the given SSE chunks. */
export function mockFetch(chunks: string[], init?: ResponseInit) {
  const fn = vi.fn(async () => sseResponse(chunks, init))
  vi.stubGlobal('fetch', fn)
  return fn
}
