/**
 * Building blocks for an agent's output parser: routing its own CUSTOM events to the chat
 * panel or the output panel (docs/ag-ui-protocol.md §5). TEXT_MESSAGE_* always goes to chat
 * and is handled by `defaultOutputParse`; these only ever look at CUSTOM events.
 *
 *   output: {
 *     parse: outputParser(
 *       panelItem('lesson', { kind: 'markdown' }),   // lesson.start/.delta/.end → output panel
 *       chatPart('quiz'),                             // quiz → a card in the chat
 *     ),
 *     parts: { quiz: QuizCard },
 *   }
 */
import { EventType, type CustomEvent } from '@ag-ui/core'
import { appendToDisplay, showDisplay, upsertPart } from './chatState'
import { defaultOutputParse } from './defineAgent'
import type { AgentEvent, ChatState, OutputContext, OutputParser } from './types'

/** Handles the events it knows, returning the new state; `undefined` for any other event. */
export type EventHandler<TConfig = unknown> = (
  state: ChatState,
  event: AgentEvent,
  ctx: OutputContext<TConfig>,
) => ChatState | undefined

/** Narrows an event to a CUSTOM event, optionally with the given name. */
export function isCustomEvent(event: AgentEvent, name?: string): event is CustomEvent {
  return event.type === EventType.CUSTOM && (name === undefined || event.name === name)
}

/**
 * An output parser built from handlers: the first handler that returns a state wins; events
 * no handler takes go to `defaultOutputParse` (chat text; everything else is ignored).
 */
export function outputParser<TConfig>(...handlers: EventHandler<TConfig>[]): OutputParser<TConfig> {
  return (state, event, ctx) => {
    for (const handle of handlers) {
      const next = handle(state, event, ctx)
      if (next !== undefined) return next
    }
    return defaultOutputParse(state, event, ctx)
  }
}

type Value = Record<string, unknown>

const valueOf = (event: CustomEvent): Value | null =>
  event.value !== null && typeof event.value === 'object' ? (event.value as Value) : null

const idOf = (value: Value | null): string | null =>
  typeof value?.id === 'string' && value.id ? value.id : null

const text = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)

/** The part of a custom event name after `<name>`: '' for `<name>`, 'start' for `<name>.start`… */
function suffixOf(event: AgentEvent, name: string): string | null {
  if (!isCustomEvent(event)) return null
  if (event.name === name) return ''
  return event.name.startsWith(`${name}.`) ? event.name.slice(name.length + 1) : null
}

/**
 * An output-panel item named `name`. Every value carries the item's `id`:
 *
 *   `<name>`        { id, title?, kind?, data }  opens the item whole (or replaces it)
 *   `<name>.start`  { id, title?, kind? }        opens an empty text item
 *   `<name>.delta`  { id, text }                 appends text to it
 *   `<name>.end`    { id }                       the item is complete
 *
 * `kind` (which renderer draws it) defaults to `options.kind`. The item is linked to the
 * assistant message as a chip. Events without an id, or a delta for an unknown id, are ignored.
 */
export function panelItem(name: string, options: { kind: string }): EventHandler {
  return (state, event, { messageId }) => {
    const suffix = suffixOf(event, name)
    if (suffix === null) return undefined
    const value = valueOf(event as CustomEvent)
    const id = idOf(value)
    if (!id || !value) return state

    switch (suffix) {
      case '':
      case 'start':
        return showDisplay(state, messageId, {
          id,
          kind: text(value.kind, options.kind),
          title: text(value.title),
          data: suffix === 'start' ? '' : value.data,
        })
      case 'delta':
        return appendToDisplay(state, id, text(value.text))
      default:
        // `.end`, and any other suffix: nothing to change.
        return state
    }
  }
}

/**
 * A chat card named `name`: `<name>` { id, …data } adds a custom part to the assistant message,
 * or replaces the part with the same id. It is drawn by the profile's `output.parts[name]`,
 * which receives the whole value as `data`.
 */
export function chatPart(name: string): EventHandler {
  return (state, event, { messageId }) => {
    if (!isCustomEvent(event, name)) return undefined
    const value = valueOf(event)
    const id = idOf(value)
    if (!id) return state
    return upsertPart(state, messageId, { type: 'custom', name, id, data: value })
  }
}
