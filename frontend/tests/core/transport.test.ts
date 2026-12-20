import { EventType, type RunAgentInput } from '@ag-ui/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UNAUTHORIZED_EVENT } from '@/auth/context'
import { custom, finished, frame, jsonResponse, mockFetch, runError, text } from '@tests/helpers/sse'
import { RunError, runPath, streamRun } from '@/core/transport'

const body: RunAgentInput = {
  threadId: 't1',
  runId: 'r1',
  messages: [{ id: 'u1', role: 'user', content: 'hi' }],
  tools: [],
  context: [],
}

async function collect<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = []
  for await (const v of gen) out.push(v)
  return out
}

const content = (delta: string) => ({ type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'm1', delta })

afterEach(() => vi.unstubAllGlobals())

describe('streamRun', () => {
  it('POSTs the run input as JSON to the agent run endpoint', async () => {
    const fetch = mockFetch([finished()])
    const controller = new AbortController()
    await collect(streamRun('a1', body, controller.signal))

    expect(fetch).toHaveBeenCalledWith('/api/v1/agents/a1/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      credentials: 'include',
      signal: controller.signal,
    })
    expect(runPath('a/b')).toBe('/agents/a%2Fb/run')
  })

  it('yields AG-UI events as they are and stops at RUN_FINISHED', async () => {
    mockFetch([
      frame({ type: 'RUN_STARTED', threadId: 't1', runId: 'r1' }),
      text('Hel'),
      text('lo'),
      custom('lesson.start', { id: 'L1', title: 'Fractions' }),
      finished(),
      text('ignored after the run finished'),
    ])

    expect(await collect(streamRun('a1', body))).toEqual([
      { type: EventType.RUN_STARTED, threadId: 't1', runId: 'r1' },
      content('Hel'),
      content('lo'),
      { type: EventType.CUSTOM, name: 'lesson.start', value: { id: 'L1', title: 'Fractions' } },
    ])
  })

  it('reassembles frames split across reads, several per read, and LF line endings', async () => {
    const one = 'data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"m1","delta":"split"}\n\n'
    mockFetch([one.slice(0, 7), one.slice(7, 30), one.slice(30) + text('a') + text('b'), finished()])

    expect(await collect(streamRun('a1', body))).toEqual([content('split'), content('a'), content('b')])
  })

  it('skips comments, frames without data and data without an event type', async () => {
    mockFetch([
      ': keep-alive\r\n\r\n',
      'event: ping\r\n\r\n',
      'data: {"no":"type"}\r\n\r\n',
      'data: null\r\n\r\n',
      text('ok'),
      finished(),
    ])
    expect(await collect(streamRun('a1', body))).toEqual([content('ok')])
  })

  it('throws a RunError with the message and code on RUN_ERROR', async () => {
    mockFetch([text('partial'), runError('Quota reached', 'quota')])
    const seen: unknown[] = []
    let error: unknown
    try {
      for await (const e of streamRun('a1', body)) seen.push(e)
    } catch (err) {
      error = err
    }

    expect(seen).toEqual([content('partial')])
    expect(error).toBeInstanceOf(RunError)
    expect(error).toMatchObject({ message: 'Quota reached', code: 'quota' })
  })

  it('throws when the stream ends before the run finished', async () => {
    mockFetch([text('x')])
    await expect(collect(streamRun('a1', body))).rejects.toThrow('connection to the agent was interrupted')
  })

  it('throws with the API detail on an error response, else with the status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: 'Thread not found' }, 404)))
    await expect(collect(streamRun('a1', body))).rejects.toThrow('Thread not found')

    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: [{ msg: 'bad' }] }, 422)))
    await expect(collect(streamRun('a1', body))).rejects.toThrow('Chat request failed: 422')

    mockFetch([], { status: 500 })
    await expect(collect(streamRun('a1', body))).rejects.toThrow('Chat request failed: 500')
  })

  it('throws when the response has no body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 200 })))
    await expect(collect(streamRun('a1', body))).rejects.toThrow('Chat request failed: 200')
  })

  it('signs the user out on 401', async () => {
    const signedOut = vi.fn()
    window.addEventListener(UNAUTHORIZED_EVENT, signedOut)
    mockFetch([], { status: 401 })
    await expect(collect(streamRun('a1', body))).rejects.toThrow('session has expired')
    expect(signedOut).toHaveBeenCalledOnce()
    window.removeEventListener(UNAUTHORIZED_EVENT, signedOut)
  })
})
