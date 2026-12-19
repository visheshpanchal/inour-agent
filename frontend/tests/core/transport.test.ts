import { afterEach, describe, expect, it, vi } from 'vitest'
import { UNAUTHORIZED_EVENT } from '@/auth/context'
import { mockFetch, sse } from '@tests/helpers/sse'
import { streamAgent } from '@/core/transport'
import type { AgentEvent } from '@/core/types'

const msgs = { messages: [{ role: 'user', content: 'hi' }] }

async function collect<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = []
  for await (const v of gen) out.push(v)
  return out
}

afterEach(() => vi.unstubAllGlobals())

describe('streamAgent', () => {
  it('POSTs the request body as JSON to the endpoint', async () => {
    const fetch = mockFetch([sse('done', {})])
    const controller = new AbortController()
    await collect(streamAgent('/x', msgs, controller.signal))

    expect(fetch).toHaveBeenCalledWith('/api/v1/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(msgs),
      credentials: 'include',
      signal: controller.signal,
    })
  })

  it('normalises token and display events and stops at done', async () => {
    const item = { id: 'd1', kind: 'markdown', title: 'Notes', data: '# hi' }
    mockFetch([
      sse('token', { text: 'Hel' }),
      sse('token', { text: 'lo' }),
      sse('display', item),
      sse('done', {}),
      sse('token', { text: 'ignored after done' }),
    ])

    expect(await collect(streamAgent('/chat', msgs))).toEqual<AgentEvent[]>([
      { type: 'text', text: 'Hel' },
      { type: 'text', text: 'lo' },
      { type: 'display', item },
    ])
  })

  it('reassembles frames split across reads and accepts LF line endings', async () => {
    const frame = 'event: token\ndata: {"text":"split"}\n\n'
    mockFetch([frame.slice(0, 7), frame.slice(7, 20), frame.slice(20), 'event: done\ndata: {}\n\n'])

    expect(await collect(streamAgent('/chat', msgs))).toEqual([{ type: 'text', text: 'split' }])
  })

  it('handles several frames arriving in one read', async () => {
    mockFetch([sse('token', { text: 'a' }) + sse('token', { text: 'b' }) + sse('done', {})])
    expect(await collect(streamAgent('/chat', msgs))).toEqual([
      { type: 'text', text: 'a' },
      { type: 'text', text: 'b' },
    ])
  })

  it('skips frames without data and passes other events through as custom', async () => {
    mockFetch([
      ': keep-alive comment\r\n\r\n',
      'event: token\r\n\r\n',
      sse('quiz', { q: 1 }),
      'data: {"text":"default event"}\r\n\r\n',
      sse('token', { text: 'ok' }),
    ])
    expect(await collect(streamAgent('/chat', msgs))).toEqual<AgentEvent[]>([
      { type: 'custom', name: 'quiz', data: { q: 1 } },
      { type: 'custom', name: 'message', data: { text: 'default event' } },
      { type: 'text', text: 'ok' },
    ])
  })

  it('finishes cleanly when the stream ends without a done event', async () => {
    mockFetch([sse('token', { text: 'x' })])
    expect(await collect(streamAgent('/chat', msgs))).toEqual([{ type: 'text', text: 'x' }])
  })

  it('throws on a non-OK response', async () => {
    mockFetch([], { status: 500 })
    await expect(collect(streamAgent('/chat', msgs))).rejects.toThrow(
      'Chat request failed: 500',
    )
  })

  it('throws when the response has no body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 200 })))
    await expect(collect(streamAgent('/chat', msgs))).rejects.toThrow(
      'Chat request failed: 200',
    )
  })

  it('signs the user out on 401', async () => {
    const signedOut = vi.fn()
    window.addEventListener(UNAUTHORIZED_EVENT, signedOut)
    mockFetch([], { status: 401 })
    await expect(collect(streamAgent('/chat', msgs))).rejects.toThrow('session has expired')
    expect(signedOut).toHaveBeenCalledOnce()
    window.removeEventListener(UNAUTHORIZED_EVENT, signedOut)
  })
})
