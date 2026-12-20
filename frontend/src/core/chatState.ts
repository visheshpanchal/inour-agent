/**
 * Pure helpers for building chat state. Output parsers compose these, so an agent that
 * handles one extra event only writes that case and falls back to `defaultOutputParse`.
 */
import type { ChatState, DisplayItem, Message, MessagePart, UserInput } from './types'

export const EMPTY_CHAT: ChatState = { messages: [], displays: [] }

/** The plain text of a message (its text parts joined). */
export const messageText = (m: Message) =>
  m.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('')

export function updateMessage(
  state: ChatState,
  id: string,
  fn: (m: Message) => Message,
): ChatState {
  return { ...state, messages: state.messages.map((m) => (m.id === id ? fn(m) : m)) }
}

/** Appends streamed text, extending the message's last text part when it is the last part. */
export function appendText(state: ChatState, messageId: string, text: string): ChatState {
  return updateMessage(state, messageId, (m) => {
    const last = m.parts.at(-1)
    const parts: MessagePart[] =
      last?.type === 'text'
        ? [...m.parts.slice(0, -1), { type: 'text', text: last.text + text }]
        : [...m.parts, { type: 'text', text }]
    return { ...m, parts }
  })
}

/** Adds a part to a message. */
export function addPart(state: ChatState, messageId: string, part: MessagePart): ChatState {
  return updateMessage(state, messageId, (m) => ({ ...m, parts: [...m.parts, part] }))
}

/** Adds a display, or replaces the one with the same id. */
export function upsertDisplay(state: ChatState, item: DisplayItem): ChatState {
  const exists = state.displays.some((d) => d.id === item.id)
  return {
    ...state,
    displays: exists
      ? state.displays.map((d) => (d.id === item.id ? item : d))
      : [...state.displays, item],
  }
}

/**
 * Appends text to a display whose `data` is a string (e.g. a streamed markdown item).
 * An unknown id or non-string data leaves the state unchanged.
 */
export function appendToDisplay(state: ChatState, id: string, text: string): ChatState {
  const item = state.displays.find((d) => d.id === id)
  if (!item || typeof item.data !== 'string') return state
  return upsertDisplay(state, { ...item, data: item.data + text })
}

/**
 * Adds a custom part to a message, or replaces the custom part with the same `id`
 * (e.g. a chat card that fills in while it streams).
 */
export function upsertPart(
  state: ChatState,
  messageId: string,
  part: Extract<MessagePart, { type: 'custom' }> & { id: string },
): ChatState {
  return updateMessage(state, messageId, (m) => {
    const exists = m.parts.some((p) => p.type === 'custom' && p.id === part.id)
    return {
      ...m,
      parts: exists
        ? m.parts.map((p) => (p.type === 'custom' && p.id === part.id ? part : p))
        : [...m.parts, part],
    }
  })
}

export function removeDisplay(state: ChatState, id: string): ChatState {
  return {
    displays: state.displays.filter((d) => d.id !== id),
    messages: state.messages.map((m) => ({
      ...m,
      parts: m.parts.filter((p) => !(p.type === 'display' && p.id === id)),
    })),
  }
}

/** Upserts a display and links it to the message once (as a chip). */
export function showDisplay(state: ChatState, messageId: string, item: DisplayItem): ChatState {
  const next = upsertDisplay(state, item)
  return updateMessage(next, messageId, (m) =>
    m.parts.some((p) => p.type === 'display' && p.id === item.id)
      ? m
      : { ...m, parts: [...m.parts, { type: 'display', id: item.id }] },
  )
}

/** The user message for an input: its text, then one part per attachment. */
export function userMessage(id: string, input: UserInput): Message {
  const parts: MessagePart[] = []
  if (input.text.trim()) parts.push({ type: 'text', text: input.text.trim() })
  for (const f of input.files) parts.push({ type: 'file', name: f.name, size: f.size, mime: f.type })
  if (input.audio) parts.push({ type: 'audio', size: input.audio.size, mime: input.audio.type })
  return { id, role: 'user', parts }
}
