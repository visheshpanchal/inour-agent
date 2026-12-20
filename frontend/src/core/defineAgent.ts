import { EventType, type Message as AguiMessage } from '@ag-ui/core'
import { appendText, messageText } from './chatState'
import type {
  AgentProfile,
  InputCapabilities,
  InputParser,
  Message,
  OutputParser,
} from './types'

/**
 * The chat history as AG-UI messages: each message's chat text, keeping its id.
 * Display chips and custom parts are not chat text, so they are never sent back to the agent.
 * Messages without text (e.g. a reply that only opened a display) are left out.
 */
export function toAguiMessages(history: Message[]): AguiMessage[] {
  return history.flatMap((m) => {
    const content = messageText(m)
    return content ? [{ id: m.id, role: m.role, content }] : []
  })
}

/**
 * Default request body (AG-UI RunAgentInput): the text history plus the new user message.
 * Agents that accept files or audio, or send `forwardedProps`, bring their own parser
 * (they can call this one and add to its result).
 */
export const defaultInputParse: InputParser<unknown> = (input, ctx) => {
  if (input.files.length || input.audio) {
    throw new Error('This agent cannot send attachments.')
  }
  return {
    threadId: ctx.threadId,
    runId: ctx.runId,
    messages: [
      ...toAguiMessages(ctx.history),
      { id: ctx.userMessageId, role: 'user', content: input.text.trim() },
    ],
    tools: [],
    context: [],
  }
}

/**
 * Default output: TEXT_MESSAGE_CONTENT streams into the assistant message (chat panel).
 * Custom events are the agent's own: its parser routes them (to the chat or the output panel)
 * and falls back to this one for everything else, which is ignored.
 */
export const defaultOutputParse: OutputParser<unknown> = (state, event, { messageId }) => {
  if (event.type === EventType.TEXT_MESSAGE_CONTENT) return appendText(state, messageId, event.delta)
  return state
}

type DeepPartialProfile<TConfig> = Pick<AgentProfile<TConfig>, 'id' | 'name' | 'icon'> & {
  description?: string
  input?: Partial<AgentProfile<TConfig>['input']>
  output?: Partial<AgentProfile<TConfig>['output']>
  config?: Partial<AgentProfile<TConfig>['config']>
}

/** Fills defaults so an agent only states what is different about it. */
export function defineAgent<TConfig = Record<string, unknown>>(
  spec: DeepPartialProfile<TConfig>,
): AgentProfile<TConfig> {
  return {
    ...spec,
    description: spec.description ?? '',
    input: {
      capabilities: {},
      placeholder: `Message ${spec.name}…`,
      emptyTitle: `How can ${spec.name} help?`,
      suggestions: [],
      parse: defaultInputParse,
      ...spec.input,
    },
    output: {
      parse: defaultOutputParse,
      renderers: {},
      parts: {},
      panelMode: 'side',
      ...spec.output,
    },
    config: {
      defaults: {} as TConfig,
      ...spec.config,
    },
  }
}

export function resolveCapabilities<TConfig>(
  profile: AgentProfile<TConfig>,
  config: TConfig,
): InputCapabilities {
  const { capabilities } = profile.input
  return typeof capabilities === 'function' ? capabilities(config) : capabilities
}
