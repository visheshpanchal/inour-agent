import { act, renderHook, waitFor } from '@testing-library/react'
import { Bot } from 'lucide-react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addPart, upsertDisplay } from '@/core/chatState'
import { defaultOutputParse, defineAgent } from '@/core/defineAgent'
import type { AgentEvent, AnyAgentProfile, DisplayItem, OutputParser } from '@/core/types'
import { useAgentChat } from '@/core/useAgentChat'

const streamAgent = vi.hoisted(() => vi.fn())
vi.mock('@/core/transport', () => ({ streamAgent }))

const agent = defineAgent({ id: 'a', name: 'A', icon: Bot, endpoint: '/a' })

function events(...evs: AgentEvent[]) {
  return async function* () {
    for (const e of evs) yield e
  }
}

/** A stream that stays open until `release()` is called, and fails if aborted. */
function controllable() {
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const impl = async function* (_e: string, _b: unknown, signal: AbortSignal) {
    yield { type: 'text', text: 'partial' } as AgentEvent
    await Promise.race([
      gate,
      new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))),
    ])
  }
  return { impl, release: () => release() }
}

const display = (id: string, title = id): DisplayItem => ({ id, kind: 'markdown', title, data: '' })
const textOf = (parts: { type: string; text?: string }[]) => parts.map((p) => p.text ?? '').join('')

function setup(profile: AnyAgentProfile = agent, config: unknown = {}, onDisplay = vi.fn()) {
  return renderHook((props) => useAgentChat(props), { initialProps: { profile, config, onDisplay } })
}

beforeEach(() => {
  let n = 0
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `id-${++n}` as `${string}-${string}-${string}-${string}-${string}`)
})

describe('useAgentChat', () => {
  it('starts empty', () => {
    const { result } = setup()
    expect(result.current).toMatchObject({ messages: [], displays: [], isStreaming: false, error: null })
  })

  it('streams text into an assistant message via the default parsers', async () => {
    streamAgent.mockImplementation(events({ type: 'text', text: 'Hel' }, { type: 'text', text: 'lo' }))
    const { result } = setup()

    await act(() => result.current.send('  hi  '))

    expect(result.current.messages).toEqual([
      { id: 'id-1', role: 'user', parts: [{ type: 'text', text: 'hi' }] },
      { id: 'id-2', role: 'assistant', parts: [{ type: 'text', text: 'Hello' }] },
    ])
    expect(streamAgent).toHaveBeenCalledWith(
      '/a',
      { messages: [{ role: 'user', content: 'hi' }] },
      expect.any(AbortSignal),
    )
  })

  it('sends the text history on later turns', async () => {
    streamAgent.mockImplementation(events({ type: 'text', text: 'A1' }))
    const { result } = setup()
    await act(() => result.current.send('Q1'))
    streamAgent.mockImplementation(events({ type: 'text', text: 'A2' }))
    await act(() => result.current.send({ text: 'Q2' }))

    expect(streamAgent).toHaveBeenLastCalledWith(
      '/a',
      {
        messages: [
          { role: 'user', content: 'Q1' },
          { role: 'assistant', content: 'A1' },
          { role: 'user', content: 'Q2' },
        ],
      },
      expect.any(AbortSignal),
    )
  })

  it("uses the profile's input parser with the history and config", async () => {
    streamAgent.mockImplementation(events())
    const parse = vi.fn(async () => ({ custom: true }))
    const profile = defineAgent({ id: 'p', name: 'P', icon: Bot, endpoint: '/p', input: { parse } })
    const { result } = setup(profile, { level: 2 })

    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' })
    await act(() => result.current.send({ files: [file] }))

    expect(parse).toHaveBeenCalledWith({ text: '', files: [file], audio: null }, { history: [], config: { level: 2 } })
    expect(streamAgent).toHaveBeenCalledWith('/p', { custom: true }, expect.any(AbortSignal))
    expect(result.current.messages[0].parts).toEqual([
      { type: 'file', name: 'a.pdf', size: 1, mime: 'application/pdf' },
    ])
  })

  it("uses the profile's output parser for custom events", async () => {
    const parse: OutputParser<unknown> = (state, event, ctx) =>
      event.type === 'custom' && event.name === 'score'
        ? addPart(state, ctx.messageId, { type: 'custom', name: 'score', data: event.data })
        : defaultOutputParse(state, event, ctx)
    const profile = defineAgent({ id: 'p', name: 'P', icon: Bot, endpoint: '/p', output: { parse } })
    streamAgent.mockImplementation(
      events({ type: 'text', text: 'Done' }, { type: 'custom', name: 'score', data: 9 }, { type: 'custom', name: 'x', data: 0 }),
    )
    const { result } = setup(profile)
    await act(() => result.current.send('go'))
    expect(result.current.messages[1].parts).toEqual([
      { type: 'text', text: 'Done' },
      { type: 'custom', name: 'score', data: 9 },
    ])
  })

  it('ignores empty input', async () => {
    const { result } = setup()
    await act(() => result.current.send('   '))
    await act(() => result.current.send({}))
    expect(streamAgent).not.toHaveBeenCalled()
  })

  it('ignores sends while a reply is streaming', async () => {
    const s = controllable()
    streamAgent.mockImplementation(s.impl)
    const { result } = setup()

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

  it('adds displays, updates them in place, links them once and reports each change', async () => {
    const onDisplay = vi.fn()
    const v2 = { ...display('a', 'A v2'), data: 'new' }
    streamAgent.mockImplementation(
      events(
        { type: 'display', item: display('a', 'A') },
        { type: 'display', item: display('b') },
        { type: 'display', item: v2 },
      ),
    )
    const { result } = setup(agent, {}, onDisplay)
    await act(() => result.current.send('go'))

    expect(result.current.displays).toEqual([v2, display('b')])
    expect(result.current.messages[1].parts).toEqual([
      { type: 'display', id: 'a' },
      { type: 'display', id: 'b' },
    ])
    expect(onDisplay.mock.calls.map((c) => c[0].id)).toEqual(['a', 'b', 'a'])
  })

  it('update() changes state directly and reports new displays', () => {
    const onDisplay = vi.fn()
    const { result } = setup(agent, {}, onDisplay)
    act(() => result.current.update((s) => upsertDisplay(s, display('p'))))
    expect(result.current.displays).toEqual([display('p')])
    expect(onDisplay).toHaveBeenCalledOnce()
    act(() => result.current.update((s) => s)) // no change, no report
    expect(onDisplay).toHaveBeenCalledOnce()
  })

  it('uses the latest callbacks and config', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const parse = vi.fn(() => ({}))
    const profile = defineAgent({ id: 'p', name: 'P', icon: Bot, endpoint: '/p', input: { parse } })
    streamAgent.mockImplementation(events({ type: 'display', item: display('x') }))
    const { result, rerender } = setup(profile, { v: 1 }, first)
    rerender({ profile, config: { v: 2 }, onDisplay: second })

    await act(() => result.current.send('go'))
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
    expect(parse).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ config: { v: 2 } }))
  })

  it('reports errors (including from the input parser) and drops the empty reply', async () => {
    const { result } = setup()
    await act(() => result.current.send({ text: 'hi', files: [new File(['x'], 'a.txt')] }))

    expect(result.current.error).toBe('This agent cannot send attachments.')
    expect(result.current.messages.map((m) => m.role)).toEqual(['user'])
    expect(result.current.isStreaming).toBe(false)
    expect(streamAgent).not.toHaveBeenCalled()
  })

  it('keeps a partial reply when the stream fails midway', async () => {
    streamAgent.mockImplementation(async function* () {
      yield { type: 'text', text: 'part' }
      throw 'not an Error'
    })
    const { result } = setup()
    await act(() => result.current.send('hi'))
    expect(result.current.error).toBe('Something went wrong')
    expect(textOf(result.current.messages[1].parts)).toBe('part')
  })

  it('clears the previous error on the next send', async () => {
    // oxlint-disable-next-line require-yield -- a stream that fails before yielding
    streamAgent.mockImplementationOnce(async function* () {
      throw new Error('boom')
    })
    const { result } = setup()
    await act(() => result.current.send('a'))
    expect(result.current.error).toBe('boom')

    streamAgent.mockImplementation(events({ type: 'text', text: 'ok' }))
    await act(() => result.current.send('b'))
    expect(result.current.error).toBeNull()
  })

  it('stop() aborts without an error and keeps the partial reply', async () => {
    streamAgent.mockImplementation(controllable().impl)
    const { result } = setup()

    let pending!: Promise<void>
    act(() => {
      pending = result.current.send('hi')
    })
    await waitFor(() => expect(textOf(result.current.messages[1]?.parts ?? [])).toBe('partial'))
    act(() => result.current.stop())
    await act(() => pending)

    expect(result.current.error).toBeNull()
    expect(result.current.isStreaming).toBe(false)
  })

  it('stop() is a no-op when idle', () => {
    const { result } = setup()
    expect(() => act(() => result.current.stop())).not.toThrow()
  })

  it('drops events still on their way after a reset, e.g. when another agent opens', async () => {
    // A stream that ignores the abort signal: the engine itself must stop listening.
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    streamAgent.mockImplementation(async function* () {
      yield { type: 'text', text: 'old' } as AgentEvent
      await gate
      yield { type: 'display', item: display('late') } as AgentEvent
    })
    const onDisplay = vi.fn()
    const { result } = setup(agent, {}, onDisplay)

    let sending!: Promise<void>
    act(() => {
      sending = result.current.send('hi')
    })
    await waitFor(() => expect(result.current.messages).toHaveLength(2))
    act(() => result.current.reset())
    release()
    await act(() => sending)

    expect(result.current.messages).toEqual([])
    expect(result.current.displays).toEqual([])
    expect(onDisplay).not.toHaveBeenCalled()
    expect(result.current.error).toBeNull()
  })

  it('reset() clears messages, displays and errors', async () => {
    streamAgent.mockImplementation(events({ type: 'text', text: 'x' }, { type: 'display', item: display('d') }))
    const { result } = setup()
    await act(() => result.current.send('hi'))
    act(() => result.current.reset())
    expect(result.current).toMatchObject({ messages: [], displays: [], error: null })
  })
})
