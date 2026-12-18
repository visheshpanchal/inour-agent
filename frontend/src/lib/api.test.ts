import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, sse, sseResponse } from '@/test/sse'
import type { AgentEvent } from '@/types/agent'
import { streamAgent, streamChat } from './api'

const msgs = [{ role: 'user' as const, content: 'hi' }]

async function collect<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = []
  for await (const v of gen) out.push(v)
  return out
}

afterEach(() => vi.unstubAllGlobals())

describe('streamAgent', () => {
  it('POSTs the messages as JSON to the endpoint', async () => {
    const fetch = mockFetch([sse('done', {})])
    const controller = new AbortController()
    await collect(streamAgent('/x', msgs, controller.signal))

    expect(fetch).toHaveBeenCalledWith('/api/v1/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ messages: msgs }),
      credentials: 'include',
      signal: controller.signal,
    })
  })

  it('parses token and display events and stops at done', async () => {
    const item = { id: 'd1', kind: 'markdown', title: 'Notes', data: '# hi' }
    mockFetch([
      sse('token', { text: 'Hel' }),
      sse('token', { text: 'lo' }),
      sse('display', item),
      sse('done', {}),
      sse('token', { text: 'ignored after done' }),
    ])

    expect(await collect(streamAgent('/chat', msgs))).toEqual<AgentEvent[]>([
      { type: 'token', text: 'Hel' },
      { type: 'token', text: 'lo' },
      { type: 'display', item },
    ])
  })

  it('reassembles frames split across reads and accepts LF line endings', async () => {
    const frame = 'event: token\ndata: {"text":"split"}\n\n'
    mockFetch([frame.slice(0, 7), frame.slice(7, 20), frame.slice(20), 'event: done\ndata: {}\n\n'])

    expect(await collect(streamAgent('/chat', msgs))).toEqual([{ type: 'token', text: 'split' }])
  })

  it('handles several frames arriving in one read', async () => {
    mockFetch([sse('token', { text: 'a' }) + sse('token', { text: 'b' }) + sse('done', {})])
    expect(await collect(streamAgent('/chat', msgs))).toEqual([
      { type: 'token', text: 'a' },
      { type: 'token', text: 'b' },
    ])
  })

  it('skips frames without data and unknown events', async () => {
    mockFetch([
      ': keep-alive comment\r\n\r\n',
      'event: token\r\n\r\n',
      sse('ping', { x: 1 }),
      'data: {"text":"default event"}\r\n\r\n',
      sse('token', { text: 'ok' }),
    ])
    expect(await collect(streamAgent('/chat', msgs))).toEqual([{ type: 'token', text: 'ok' }])
  })

  it('finishes cleanly when the stream ends without a done event', async () => {
    mockFetch([sse('token', { text: 'x' })])
    expect(await collect(streamAgent('/chat', msgs))).toEqual([{ type: 'token', text: 'x' }])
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
})

describe('streamChat', () => {
  it('posts to /api/v1/chat and yields only token text', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) =>
      sseResponse([
        sse('token', { text: 'a' }),
        sse('display', { id: '1', kind: 'json', title: 't', data: {} }),
        sse('token', { text: 'b' }),
        sse('done', {}),
      ]),
    )
    vi.stubGlobal('fetch', fetch)

    expect(await collect(streamChat(msgs))).toEqual(['a', 'b'])
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/chat')
  })
})
