import { EventType } from '@ag-ui/core'
import { Bot } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import {
  addPart,
  appendText,
  appendToDisplay,
  EMPTY_CHAT,
  messageText,
  removeDisplay,
  showDisplay,
  upsertPart,
  userMessage,
} from '@/core/chatState'
import {
  defaultInputParse,
  defaultOutputParse,
  defineAgent,
  resolveCapabilities,
  toAguiMessages,
} from '@/core/defineAgent'
import type { ChatState, Message } from '@/core/types'

const base = { id: 'x', name: 'Xavier', icon: Bot }

describe('defineAgent', () => {
  it('fills every slot with defaults', () => {
    const agent = defineAgent(base)
    expect(agent.description).toBe('')
    expect(agent.input).toMatchObject({
      capabilities: {},
      placeholder: 'Message Xavier…',
      emptyTitle: 'How can Xavier help?',
      suggestions: [],
      parse: defaultInputParse,
    })
    expect(agent.output).toMatchObject({ parse: defaultOutputParse, renderers: {}, parts: {}, panelMode: 'side' })
    expect(agent.config).toEqual({ defaults: {} })
  })

  it('lets a profile override only what differs', () => {
    const agent = defineAgent({
      ...base,
      input: { placeholder: 'Type', capabilities: { audio: {} } },
      output: { panelMode: 'wide' },
      config: { defaults: { level: 1 } },
    })
    expect(agent.input.placeholder).toBe('Type')
    expect(agent.input.emptyTitle).toBe('How can Xavier help?')
    expect(agent.output.panelMode).toBe('wide')
    expect(agent.output.parse).toBe(defaultOutputParse)
    expect(agent.config.defaults).toEqual({ level: 1 })
  })

  it('resolves capabilities, which may depend on config', () => {
    const fixed = defineAgent({ ...base, input: { capabilities: { files: { accept: ['*/*'] } } } })
    expect(resolveCapabilities(fixed, {})).toEqual({ files: { accept: ['*/*'] } })

    const voice = defineAgent<{ voice: boolean }>({
      ...base,
      input: { capabilities: (c) => (c.voice ? { audio: {} } : {}) },
      config: { defaults: { voice: false } },
    })
    expect(resolveCapabilities(voice, { voice: false })).toEqual({})
    expect(resolveCapabilities(voice, { voice: true })).toEqual({ audio: {} })
  })
})

const msg = (id: string, role: Message['role'], text: string): Message => ({
  id,
  role,
  parts: text ? [{ type: 'text', text }] : [],
})

describe('default parsers', () => {
  const ids = { threadId: 't1', runId: 'r1', userMessageId: 'u9' }

  it('input: an AG-UI run with the text history (ids kept) plus the new message', () => {
    const history = [msg('1', 'user', 'Q'), msg('2', 'assistant', ''), msg('3', 'assistant', 'A')]
    expect(defaultInputParse({ text: ' next ', files: [], audio: null }, { history, config: {}, ...ids })).toEqual({
      threadId: 't1',
      runId: 'r1',
      messages: [
        { id: '1', role: 'user', content: 'Q' },
        { id: '3', role: 'assistant', content: 'A' },
        { id: 'u9', role: 'user', content: 'next' },
      ],
      tools: [],
      context: [],
    })
  })

  it('input: never sends display chips or custom parts back, only chat text', () => {
    const reply: Message = {
      id: 'a',
      role: 'assistant',
      parts: [
        { type: 'text', text: 'Here is ' },
        { type: 'display', id: 'L1' },
        { type: 'custom', name: 'quiz', id: 'q', data: { question: '?' } },
        { type: 'text', text: 'your lesson.' },
      ],
    }
    const onlyCard: Message = { id: 'b', role: 'assistant', parts: [{ type: 'display', id: 'd' }] }
    expect(toAguiMessages([reply, onlyCard])).toEqual([
      { id: 'a', role: 'assistant', content: 'Here is your lesson.' },
    ])
  })

  it('input: refuses attachments', () => {
    const ctx = { history: [], config: {}, ...ids }
    expect(() => defaultInputParse({ text: '', files: [], audio: new Blob() }, ctx)).toThrow('attachments')
  })

  it('output: chat text streams into the message; every other event is ignored', () => {
    const state: ChatState = { messages: [msg('m', 'assistant', '')], displays: [] }
    const ctx = { messageId: 'm', config: {} }
    const next = defaultOutputParse(state, { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'x', delta: 'Hi' }, ctx)
    expect(messageText(next.messages[0])).toBe('Hi')

    expect(defaultOutputParse(state, { type: EventType.CUSTOM, name: 'x', value: 1 }, ctx)).toBe(state)
    expect(defaultOutputParse(state, { type: EventType.TEXT_MESSAGE_START, messageId: 'x' }, ctx)).toBe(state)
  })
})

describe('chat state helpers', () => {
  const start: ChatState = { messages: [msg('m', 'assistant', '')], displays: [] }

  it('appendText extends the last text part, or starts a new one after other parts', () => {
    let s = appendText(start, 'm', 'Hel')
    s = appendText(s, 'm', 'lo')
    s = addPart(s, 'm', { type: 'display', id: 'd' })
    s = appendText(s, 'm', '!')
    expect(s.messages[0].parts).toEqual([
      { type: 'text', text: 'Hello' },
      { type: 'display', id: 'd' },
      { type: 'text', text: '!' },
    ])
    expect(messageText(s.messages[0])).toBe('Hello!')
    expect(start.messages[0].parts).toEqual([]) // never mutated
  })

  it('removeDisplay drops the display and its chips', () => {
    const item = { id: 'd', kind: 'json', title: 'D', data: 1 }
    const s = removeDisplay(showDisplay(start, 'm', item), 'd')
    expect(s.displays).toEqual([])
    expect(s.messages[0].parts).toEqual([])
  })

  it('appendToDisplay appends to string data; unknown ids and non-text data are left alone', () => {
    const s = showDisplay(start, 'm', { id: 'L1', kind: 'markdown', title: 'L', data: 'A ' })
    expect(appendToDisplay(s, 'L1', 'fraction').displays[0].data).toBe('A fraction')
    expect(appendToDisplay(s, 'nope', 'x')).toBe(s)

    const json = showDisplay(start, 'm', { id: 'j', kind: 'json', title: 'J', data: { a: 1 } })
    expect(appendToDisplay(json, 'j', 'x')).toBe(json)
  })

  it('upsertPart adds a custom part, then replaces the one with the same id', () => {
    let s = upsertPart(start, 'm', { type: 'custom', name: 'quiz', id: 'q', data: 1 })
    s = upsertPart(s, 'm', { type: 'custom', name: 'quiz', id: 'other', data: 9 })
    s = upsertPart(s, 'm', { type: 'custom', name: 'quiz', id: 'q', data: 2 })
    expect(s.messages[0].parts).toEqual([
      { type: 'custom', name: 'quiz', id: 'q', data: 2 },
      { type: 'custom', name: 'quiz', id: 'other', data: 9 },
    ])
  })

  it('userMessage lists text, files and audio', () => {
    const f = new File(['ab'], 'a.png', { type: 'image/png' })
    expect(userMessage('u', { text: ' hi ', files: [f], audio: new Blob(['x'], { type: 'audio/ogg' }) })).toEqual({
      id: 'u',
      role: 'user',
      parts: [
        { type: 'text', text: 'hi' },
        { type: 'file', name: 'a.png', size: 2, mime: 'image/png' },
        { type: 'audio', size: 1, mime: 'audio/ogg' },
      ],
    })
    expect(userMessage('u', { text: '  ', files: [], audio: null }).parts).toEqual([])
  })

  it('EMPTY_CHAT is empty', () => {
    expect(EMPTY_CHAT).toEqual({ messages: [], displays: [] })
  })
})
