import { messageText, showDisplay, appendText } from './chatState'
import type {
  AgentProfile,
  InputCapabilities,
  InputParser,
  OutputParser,
} from './types'

/**
 * Default request body: `{ messages: [{ role, content }] }` with the whole text history.
 * Agents that accept files or audio must bring their own parser.
 */
export const defaultInputParse: InputParser<unknown> = (input, { history }) => {
  if (input.files.length || input.audio) {
    throw new Error('This agent cannot send attachments.')
  }
  const messages = history
    .map((m) => ({ role: m.role, content: messageText(m) }))
    .filter((m) => m.content)
  return { messages: [...messages, { role: 'user', content: input.text.trim() }] }
}

/** Default output: text streams into the message, displays open in the panel. */
export const defaultOutputParse: OutputParser<unknown> = (state, event, { messageId }) => {
  switch (event.type) {
    case 'text':
      return appendText(state, messageId, event.text)
    case 'display':
      return showDisplay(state, messageId, event.item)
    default:
      return state
  }
}

type DeepPartialProfile<TConfig> = Pick<AgentProfile<TConfig>, 'id' | 'name' | 'icon' | 'endpoint'> & {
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
