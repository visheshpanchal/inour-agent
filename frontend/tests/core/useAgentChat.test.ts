import { act, renderHook, waitFor } from '@testing-library/react'
import { Bot } from 'lucide-react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EventType, type RunAgentInput } from '@ag-ui/core'
import { addPart, upsertDisplay } from '@/core/chatState'
import { isCustomEvent, outputParser, panelItem } from '@/core/customEvents'
import { defaultOutputParse, defineAgent } from '@/core/defineAgent'
import type { AgentEvent, AnyAgentProfile, DisplayItem, OutputParser } from '@/core/types'
import { useAgentChat } from '@/core/useAgentChat'
import type { UserAgent } from '@/types/project'
import { TEST_AGENT } from '@tests/helpers/sse'

const streamRun = vi.hoisted(() => vi.fn())
vi.mock('@/core/transport', () => ({ streamRun }))

const agent = defineAgent({ id: 'a', name: 'A', icon: Bot })
/** An agent whose `display` custom events open output-panel items. */
const panelAgent = defineAgent({
  id: 'p',
  name: 'P',
  icon: Bot,
  output: { parse: outputParser(panelItem('display', { kind: 'markdown' })) },
})
const userAgent: UserAgent = TEST_AGENT

/** AG-UI events, as the transport yields them. */
const text = (delta: string): AgentEvent => ({ type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'srv', delta })
const custom = (name: string, value: unknown): AgentEvent => ({ type: EventType.CUSTOM, name, value })
const shown = (item: DisplayItem) => custom('display', item)

/** The body the default input parser sends. */
const run = (runId: string, messages: RunAgentInput['messages']): RunAgentInput => ({
  threadId: 't1',
  runId,
  messages,
  tools: [],
  context: [],
})

function events(...evs: AgentEvent[]) {
  return async function* () {
    for (const e of evs) yield e
  }
}

/** A stream that stays open until `release()` is called, and fails if aborted. */
function controllable() {
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const impl = async function* (_a: string, _b: unknown, signal: AbortSignal) {
    yield text('partial')
    await Promise.race([
      gate,
      new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))),
    ])
  }
  return { impl, release: () => release() }
}

const display = (id: string, title = id): DisplayItem => ({ id, kind: 'markdown', title, data: '' })
const textOf = (parts: { type: string; text?: string }[]) => parts.map((p) => p.text ?? '').join('')

function setup(
  profile: AnyAgentProfile = agent,
  config: unknown = {},
  onDisplay = vi.fn(),
  agentRow: UserAgent | null = userAgent,
) {
  return renderHook((props) => useAgentChat(props), {
    initialProps: { profile, userAgent: agentRow, config, onDisplay },
  })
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

  it("runs the user agent in its thread and streams text into an assistant message", async () => {
    streamRun.mockImplementation(events(text('Hel'), text('lo')))
    const { result } = setup()

    await act(() => result.current.send('  hi  '))

    expect(result.current.messages).toEqual([
      { id: 'id-1', role: 'user', parts: [{ type: 'text', text: 'hi' }] },
      { id: 'id-2', role: 'assistant', parts: [{ type: 'text', text: 'Hello' }] },
    ])
    expect(streamRun).toHaveBeenCalledWith(
      'a1',
      run('id-3', [{ id: 'id-1', role: 'user', content: 'hi' }]),
      expect.any(AbortSignal),
    )
  })

  it('sends the text history with a new runId on later turns, in the same thread', async () => {
    streamRun.mockImplementation(events(text('A1')))
    const { result } = setup()
    await act(() => result.current.send('Q1'))
    streamRun.mockImplementation(events(text('A2')))
    await act(() => result.current.send({ text: 'Q2' }))

    expect(streamRun).toHaveBeenLastCalledWith(
      'a1',
      run('id-6', [
        { id: 'id-1', role: 'user', content: 'Q1' },
        { id: 'id-2', role: 'assistant', content: 'A1' },
        { id: 'id-4', role: 'user', content: 'Q2' },
      ]),
      expect.any(AbortSignal),
    )
  })

  it('does nothing without a user agent, and reports an agent without a thread', async () => {
    const none = setup(agent, {}, vi.fn(), null)
    await act(() => none.result.current.send('hi'))
    expect(none.result.current.messages).toEqual([])

    const threadless = setup(agent, {}, vi.fn(), { ...userAgent, thread_ids: [] })
    await act(() => threadless.result.current.send('hi'))
    expect(threadless.result.current.error).toMatch('no conversation')
    expect(threadless.result.current.messages).toEqual([])
    expect(streamRun).not.toHaveBeenCalled()
  })

  it("uses the profile's input parser with the history, config and run ids", async () => {
    streamRun.mockImplementation(events())
    const body = { ...run('r', []), forwardedProps: { level: 2 } }
    const parse = vi.fn(async () => body)
    const profile = defineAgent({ id: 'p', name: 'P', icon: Bot, input: { parse } })
    const { result } = setup(profile, { level: 2 })

    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' })
    await act(() => result.current.send({ files: [file] }))

    expect(parse).toHaveBeenCalledWith(
      { text: '', files: [file], audio: null },
      { history: [], config: { level: 2 }, threadId: 't1', runId: 'id-3', userMessageId: 'id-1' },
    )
    expect(streamRun).toHaveBeenCalledWith('a1', body, expect.any(AbortSignal))
    expect(result.current.messages[0].parts).toEqual([
      { type: 'file', name: 'a.pdf', size: 1, mime: 'application/pdf' },
    ])
  })

  it("uses the profile's output parser for custom events", async () => {
    const parse: OutputParser<unknown> = (state, event, ctx) =>
      isCustomEvent(event, 'score')
        ? addPart(state, ctx.messageId, { type: 'custom', name: 'score', data: event.value })
        : defaultOutputParse(state, event, ctx)
    const profile = defineAgent({ id: 'p', name: 'P', icon: Bot, output: { parse } })
    streamRun.mockImplementation(events(text('Done'), custom('score', 9), custom('x', 0)))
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
    expect(streamRun).not.toHaveBeenCalled()
  })

  it('ignores sends while a reply is streaming', async () => {
    const s = controllable()
    streamRun.mockImplementation(s.impl)
    const { result } = setup()

    let first!: Promise<void>
    act(() => {
      first = result.current.send('one')
    })
    await waitFor(() => expect(result.current.isStreaming).toBe(true))
    await act(() => result.current.send('two'))
    expect(streamRun).toHaveBeenCalledTimes(1)

    s.release()
    await act(() => first)
    expect(result.current.isStreaming).toBe(false)
  })

  it('adds displays, updates them in place, links them once and reports each change', async () => {
    const onDisplay = vi.fn()
    const v2 = { ...display('a', 'A v2'), data: 'new' }
    streamRun.mockImplementation(events(shown(display('a', 'A')), shown(display('b')), shown(v2)))
    const { result } = setup(panelAgent, {}, onDisplay)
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
    const parse = vi.fn(() => run('r', []))
    const profile = defineAgent({ ...panelAgent, input: { parse } })
    streamRun.mockImplementation(events(shown(display('x'))))
    const { result, rerender } = setup(profile, { v: 1 }, first)
    rerender({ profile, userAgent, config: { v: 2 }, onDisplay: second })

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
    expect(streamRun).not.toHaveBeenCalled()
  })

  it('keeps a partial reply when the stream fails midway', async () => {
    streamRun.mockImplementation(async function* () {
      yield text('part')
      throw 'not an Error'
    })
    const { result } = setup()
    await act(() => result.current.send('hi'))
    expect(result.current.error).toBe('Something went wrong')
    expect(textOf(result.current.messages[1].parts)).toBe('part')
  })

  it('clears the previous error on the next send', async () => {
    // oxlint-disable-next-line require-yield -- a stream that fails before yielding
    streamRun.mockImplementationOnce(async function* () {
      throw new Error('boom')
    })
    const { result } = setup()
    await act(() => result.current.send('a'))
    expect(result.current.error).toBe('boom')

    streamRun.mockImplementation(events(text('ok')))
    await act(() => result.current.send('b'))
    expect(result.current.error).toBeNull()
  })

  it('stop() aborts without an error and keeps the partial reply', async () => {
    streamRun.mockImplementation(controllable().impl)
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
    streamRun.mockImplementation(async function* () {
      yield text('old')
      await gate
      yield shown(display('late'))
    })
    const onDisplay = vi.fn()
    const { result } = setup(panelAgent, {}, onDisplay)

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
    streamRun.mockImplementation(events(text('x'), shown(display('d'))))
    const { result } = setup(panelAgent)
    await act(() => result.current.send('hi'))
    act(() => result.current.reset())
    expect(result.current).toMatchObject({ messages: [], displays: [], error: null })
  })
})
