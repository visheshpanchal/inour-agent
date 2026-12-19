import { Bot } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import {
  addPart,
  appendText,
  EMPTY_CHAT,
  messageText,
  removeDisplay,
  showDisplay,
  userMessage,
} from '@/core/chatState'
import { defaultInputParse, defaultOutputParse, defineAgent, resolveCapabilities } from '@/core/defineAgent'
import type { ChatState, Message } from '@/core/types'

const base = { id: 'x', name: 'Xavier', icon: Bot, endpoint: '/x' }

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
  it('input: whole text history plus the new text, skipping empty messages', () => {
    const history = [msg('1', 'user', 'Q'), msg('2', 'assistant', ''), msg('3', 'assistant', 'A')]
    expect(defaultInputParse({ text: ' next ', files: [], audio: null }, { history, config: {} })).toEqual({
      messages: [
        { role: 'user', content: 'Q' },
        { role: 'assistant', content: 'A' },
        { role: 'user', content: 'next' },
      ],
    })
  })

  it('input: refuses attachments', () => {
    const ctx = { history: [], config: {} }
    expect(() => defaultInputParse({ text: '', files: [], audio: new Blob() }, ctx)).toThrow('attachments')
  })

  it('output: ignores custom events', () => {
    const state: ChatState = { messages: [msg('m', 'assistant', '')], displays: [] }
    expect(defaultOutputParse(state, { type: 'custom', name: 'x', data: 1 }, { messageId: 'm', config: {} })).toBe(state)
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
