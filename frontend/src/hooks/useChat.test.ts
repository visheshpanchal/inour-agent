import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentEvent, DisplayItem } from '@/types/agent'
import { useChat } from './useChat'

const streamAgent = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ streamAgent }))

/** A stream that yields the given events, then finishes. */
function events(...evs: AgentEvent[]) {
  return async function* () {
    for (const e of evs) yield e
  }
}

/** A stream that stays open until `release()` is called, and fails if aborted. */
function controllable() {
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const impl = async function* (_e: string, _m: unknown, signal: AbortSignal) {
    yield { type: 'token', text: 'partial' } as AgentEvent
    await Promise.race([
      gate,
      new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))),
    ])
  }
  return { impl, release: () => release() }
}

const display = (id: string, title = id): DisplayItem => ({ id, kind: 'markdown', title, data: '' })

beforeEach(() => {
  let n = 0
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `id-${++n}` as `${string}-${string}-${string}-${string}-${string}`)
})

describe('useChat', () => {
  it('starts empty', () => {
    const { result } = renderHook(() => useChat())
    expect(result.current).toMatchObject({ messages: [], displays: [], isStreaming: false, error: null })
  })

  it('streams tokens into an assistant message', async () => {
    streamAgent.mockImplementation(events({ type: 'token', text: 'Hel' }, { type: 'token', text: 'lo' }))
    const { result } = renderHook(() => useChat())

    await act(() => result.current.send('  hi  '))

    expect(result.current.messages).toEqual([
      { id: 'id-1', role: 'user', content: 'hi' },
      { id: 'id-2', role: 'assistant', content: 'Hello' },
    ])
    expect(result.current.isStreaming).toBe(false)
    expect(streamAgent).toHaveBeenCalledWith(
      '/api/chat',
      [{ role: 'user', content: 'hi' }],
      expect.any(AbortSignal),
    )
  })

  it('sends the whole history to a custom endpoint', async () => {
    streamAgent.mockImplementation(events({ type: 'token', text: 'A1' }))
    const { result } = renderHook(() => useChat({ endpoint: '/api/other' }))

    await act(() => result.current.send('Q1'))
    streamAgent.mockImplementation(events({ type: 'token', text: 'A2' }))
    await act(() => result.current.send('Q2'))

    expect(streamAgent).toHaveBeenLastCalledWith(
      '/api/other',
      [
        { role: 'user', content: 'Q1' },
        { role: 'assistant', content: 'A1' },
        { role: 'user', content: 'Q2' },
      ],
      expect.any(AbortSignal),
    )
    expect(result.current.messages.map((m) => m.content)).toEqual(['Q1', 'A1', 'Q2', 'A2'])
  })

  it('ignores blank input', async () => {
    const { result } = renderHook(() => useChat())
    await act(() => result.current.send('   '))
    expect(streamAgent).not.toHaveBeenCalled()
    expect(result.current.messages).toEqual([])
  })

  it('ignores sends while a reply is streaming', async () => {
    const s = controllable()
    streamAgent.mockImplementation(s.impl)
    const { result } = renderHook(() => useChat())

    let first!: Promise<void>
    act(() => {
      first = result.current.send('one')
    })
    await waitFor(() => expect(result.current.isStreaming).toBe(true))
    await act(() => result.current.send('two'))
    expect(streamAgent).toHaveBeenCalledTimes(1)

    s.release()
    await act(() => first)
    expect(result.current.isStreaming).toBe(false)
  })

  it('adds displays, updates them in place, links them to the message and calls onDisplay', async () => {
    const onDisplay = vi.fn()
    const v2 = { ...display('a', 'A v2'), data: 'new' }
    streamAgent.mockImplementation(
      events(
        { type: 'display', item: display('a', 'A') },
        { type: 'display', item: display('b') },
        { type: 'display', item: v2 },
      ),
    )
    const { result } = renderHook(() => useChat({ onDisplay }))

    await act(() => result.current.send('go'))

    expect(result.current.displays).toEqual([v2, display('b')])
    expect(result.current.messages[1].displayIds).toEqual(['a', 'b'])
    expect(onDisplay.mock.calls.map((c) => c[0].id)).toEqual(['a', 'b', 'a'])
  })

  it('uses the latest onDisplay callback', async () => {
    const first = vi.fn()
    const second = vi.fn()
    streamAgent.mockImplementation(events({ type: 'display', item: display('x') }))
    const { result, rerender } = renderHook((props) => useChat(props), {
      initialProps: { onDisplay: first },
    })
    rerender({ onDisplay: second })

    await act(() => result.current.send('go'))
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
  })

  it('reports errors and drops the empty assistant message', async () => {
    // oxlint-disable-next-line require-yield -- a stream that fails before yielding
    streamAgent.mockImplementation(async function* () {
      throw new Error('Chat request failed: 500')
    })
    const { result } = renderHook(() => useChat())

    await act(() => result.current.send('hi'))

    expect(result.current.error).toBe('Chat request failed: 500')
    expect(result.current.messages).toEqual([{ id: 'id-1', role: 'user', content: 'hi' }])
    expect(result.current.isStreaming).toBe(false)
  })

  it('keeps a partial reply when the stream fails midway', async () => {
    streamAgent.mockImplementation(async function* () {
      yield { type: 'token', text: 'part' }
      throw 'not an Error'
    })
    const { result } = renderHook(() => useChat())

    await act(() => result.current.send('hi'))

    expect(result.current.error).toBe('Something went wrong')
    expect(result.current.messages[1].content).toBe('part')
  })

  it('clears the previous error on the next send', async () => {
    // oxlint-disable-next-line require-yield -- a stream that fails before yielding
    streamAgent.mockImplementationOnce(async function* () {
      throw new Error('boom')
    })
    const { result } = renderHook(() => useChat())
    await act(() => result.current.send('a'))
    expect(result.current.error).toBe('boom')

    streamAgent.mockImplementation(events({ type: 'token', text: 'ok' }))
    await act(() => result.current.send('b'))
    expect(result.current.error).toBeNull()
  })

  it('stop() aborts without reporting an error and keeps the partial reply', async () => {
    streamAgent.mockImplementation(controllable().impl)
    const { result } = renderHook(() => useChat())

    let pending!: Promise<void>
    act(() => {
      pending = result.current.send('hi')
    })
    await waitFor(() => expect(result.current.messages[1]?.content).toBe('partial'))

    act(() => result.current.stop())
    await act(() => pending)

    expect(result.current.error).toBeNull()
    expect(result.current.isStreaming).toBe(false)
    expect(result.current.messages[1].content).toBe('partial')
  })

  it('stop() is a no-op when idle', () => {
    const { result } = renderHook(() => useChat())
    expect(() => act(() => result.current.stop())).not.toThrow()
  })

  it('reset() clears messages, displays and errors', async () => {
    streamAgent.mockImplementation(
      events({ type: 'token', text: 'x' }, { type: 'display', item: display('d') }),
    )
    const { result } = renderHook(() => useChat())
    await act(() => result.current.send('hi'))
    expect(result.current.messages).toHaveLength(2)

    act(() => result.current.reset())
    expect(result.current).toMatchObject({ messages: [], displays: [], error: null })
  })
})
