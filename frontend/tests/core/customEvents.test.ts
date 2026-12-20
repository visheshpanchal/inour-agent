import { EventType } from '@ag-ui/core'
import { describe, expect, it } from 'vitest'
import { messageText } from '@/core/chatState'
import { chatPart, isCustomEvent, outputParser, panelItem } from '@/core/customEvents'
import type { AgentEvent, ChatState } from '@/core/types'

const ctx = { messageId: 'm', config: {} }
const start: ChatState = { messages: [{ id: 'm', role: 'assistant', parts: [] }], displays: [] }
const custom = (name: string, value: unknown): AgentEvent => ({ type: EventType.CUSTOM, name, value })
const textEvent = (delta: string): AgentEvent => ({ type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'x', delta })

/** Folds events through a parser, like the chat engine does. */
const run = (parse: ReturnType<typeof outputParser>, events: AgentEvent[], state = start) =>
  events.reduce((s, e) => parse(s, e, ctx), state)

describe('isCustomEvent', () => {
  it('matches CUSTOM events, optionally by name', () => {
    expect(isCustomEvent(custom('quiz', 1))).toBe(true)
    expect(isCustomEvent(custom('quiz', 1), 'quiz')).toBe(true)
    expect(isCustomEvent(custom('quiz', 1), 'lesson')).toBe(false)
    expect(isCustomEvent(textEvent('x'))).toBe(false)
  })
})

describe('panelItem', () => {
  const parse = outputParser(panelItem('lesson', { kind: 'markdown' }))

  it('streams <name>.start/.delta/.end into one output-panel item, linked as a chip', () => {
    const s = run(parse, [
      textEvent('Here is your lesson.'),
      custom('lesson.start', { id: 'L1', title: 'Fractions' }),
      custom('lesson.delta', { id: 'L1', text: 'A fraction is ' }),
      textEvent(' Enjoy!'),
      custom('lesson.delta', { id: 'L1', text: 'part of a whole.' }),
      custom('lesson.end', { id: 'L1' }),
    ])

    expect(s.displays).toEqual([{ id: 'L1', kind: 'markdown', title: 'Fractions', data: 'A fraction is part of a whole.' }])
    // Chat text stays chat text, interleaved with the chip.
    expect(s.messages[0].parts).toEqual([
      { type: 'text', text: 'Here is your lesson.' },
      { type: 'display', id: 'L1' },
      { type: 'text', text: ' Enjoy!' },
    ])
    expect(messageText(s.messages[0])).toBe('Here is your lesson. Enjoy!')
  })

  it('a one-shot <name> opens the whole item; kind and title come from the value when given', () => {
    const s = run(parse, [
      custom('lesson', { id: 'L2', kind: 'code', data: 'f(n)' }),
      custom('lesson', { id: 'L2', kind: 'code', title: 'Fn', data: 'f(n) = 1' }),
    ])
    expect(s.displays).toEqual([{ id: 'L2', kind: 'code', title: 'Fn', data: 'f(n) = 1' }])
    expect(s.messages[0].parts).toEqual([{ type: 'display', id: 'L2' }])
  })

  it('ignores events without an id, deltas for unknown ids and unknown suffixes', () => {
    expect(run(parse, [custom('lesson.start', { title: 'no id' }), custom('lesson.start', 'not an object')])).toBe(start)
    expect(run(parse, [custom('lesson.delta', { id: 'ghost', text: 'x' })])).toBe(start)
    expect(run(parse, [custom('lesson.other', { id: 'L1' })])).toBe(start)
  })

  it('leaves other names to the next handler or the default parser', () => {
    expect(run(parse, [custom('lessons.start', { id: 'L1' }), custom('quiz', { id: 'q' })])).toBe(start)
  })
})

describe('chatPart', () => {
  it('adds a custom part to the chat, updating it in place by id', () => {
    const parse = outputParser(chatPart('quiz'), panelItem('lesson', { kind: 'markdown' }))
    const s = run(parse, [
      custom('quiz', { id: 'q1', question: '2 + 2?' }),
      custom('quiz', { id: 'q1', question: '2 + 2?', choices: ['3', '4'] }),
      custom('quiz', { question: 'no id' }),
      custom('lesson.start', { id: 'L1', title: 'T' }),
    ])

    expect(s.messages[0].parts).toEqual([
      { type: 'custom', name: 'quiz', id: 'q1', data: { id: 'q1', question: '2 + 2?', choices: ['3', '4'] } },
      { type: 'display', id: 'L1' },
    ])
  })
})
