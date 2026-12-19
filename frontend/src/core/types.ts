/**
 * The agent contract. An agent is a profile that fills three slots: input, output and config.
 * The shell (sidebar, chat, panel frame) and the transport are shared; agents never touch them.
 */
import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'
import type { UserAgent } from '@/types/project'

// --- Displays: items shown in the output panel --------------------------------------------

/** One item in the output panel. Upserting the same `id` again updates it in place. */
export interface DisplayItem<TData = unknown> {
  id: string
  /** Picks the renderer: built-ins are markdown | code | json | html | image | app. */
  kind: string
  title: string
  data: TData
}

export interface DisplayRendererProps<TData = unknown> {
  item: DisplayItem<TData>
  /** Present when rendered inside the output panel. */
  api?: PanelApi
}

// oxlint-disable-next-line typescript/no-explicit-any -- each renderer narrows its own data type
export type DisplayRenderer = ComponentType<DisplayRendererProps<any>>

// --- Messages and chat state ----------------------------------------------------------------

export type Role = 'user' | 'assistant'

export type MessagePart =
  | { type: 'text'; text: string }
  /** A link to a display item; shown as a chip that opens the panel. */
  | { type: 'display'; id: string }
  | { type: 'file'; name: string; size: number; mime: string }
  | { type: 'audio'; size: number; mime: string }
  /** Anything agent-specific; drawn by the profile's `output.parts[name]`. */
  | { type: 'custom'; name: string; data: unknown }

export interface Message {
  id: string
  role: Role
  parts: MessagePart[]
}

export interface ChatState {
  messages: Message[]
  displays: DisplayItem[]
}

// --- Stream events ----------------------------------------------------------------------------

/**
 * What the transport yields. Output parsers only ever see these, never the wire format,
 * so a new streaming format changes the transport, not the agents.
 */
export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'display'; item: DisplayItem }
  /** Any event the transport has no dedicated type for. */
  | { type: 'custom'; name: string; data: unknown }

// --- Input ------------------------------------------------------------------------------------

export interface InputCapabilities {
  /** File attachments; omit to hide the attach button. */
  files?: {
    /** MIME types or extensions, as for <input accept>, e.g. ['application/pdf', 'image/*']. */
    accept: string[]
    maxFiles?: number
    maxSizeMB?: number
  }
  /** Voice recording; omit to hide the microphone button. */
  audio?: {
    maxSeconds?: number
  }
}

/** Everything the user hands over in one send. */
export interface UserInput {
  text: string
  files: File[]
  audio: Blob | null
}

export interface InputContext<TConfig> {
  /** The conversation before this send. */
  history: Message[]
  config: TConfig
}

/** Turns the user's input into the request body for the agent's endpoint. */
export type InputParser<TConfig> = (
  input: UserInput,
  ctx: InputContext<TConfig>,
) => unknown | Promise<unknown>

export interface InputComponentProps {
  capabilities: InputCapabilities
  placeholder: string
  isStreaming: boolean
  onSend: (input: UserInput) => void
  onStop: () => void
}

// --- Output -----------------------------------------------------------------------------------

export interface OutputContext<TConfig> {
  /** The assistant message this reply streams into. */
  messageId: string
  config: TConfig
}

/** Reducer: folds one stream event into the chat state. Must not mutate `state`. */
export type OutputParser<TConfig> = (
  state: ChatState,
  event: AgentEvent,
  ctx: OutputContext<TConfig>,
) => ChatState

/** side: next to the chat · wide: most of the screen · full: replaces the chat. */
export type PanelMode = 'side' | 'wide' | 'full'

/** What an output panel (or a renderer inside it) can read and do. */
// oxlint-disable-next-line typescript/no-explicit-any -- panels narrow the config type themselves
export interface PanelApi<TConfig = any> {
  agent: AgentProfile<TConfig>
  userAgent: UserAgent
  messages: Message[]
  displays: DisplayItem[]
  isStreaming: boolean

  activeDisplay: DisplayItem | null
  openDisplay: (id: string) => void
  upsertDisplay: (item: DisplayItem) => void
  removeDisplay: (id: string) => void

  /** Sends to the agent as if the user had, e.g. a click in the panel asking a question. */
  send: (input: string | Partial<UserInput>) => void

  config: TConfig
  setConfig: (next: TConfig) => void

  mode: PanelMode
  setMode: (mode: PanelMode) => void
  close: () => void

  /** The panel's own state (open tabs, current URL…); kept while switching agents. */
  state: unknown
  setState: (state: unknown) => void
}

export interface PanelProps<TConfig = unknown> {
  api: PanelApi<TConfig>
}

export interface MessagePartProps {
  part: Extract<MessagePart, { type: 'custom' }>
}

// --- Config -----------------------------------------------------------------------------------

export interface ConfigPanelProps<TConfig> {
  value: TConfig
  onChange: (next: TConfig) => void
}

// --- The profile ------------------------------------------------------------------------------

export interface AgentProfile<TConfig = Record<string, unknown>> {
  /** Must match the agent's `agent_key` in the backend registry. */
  id: string
  name: string
  description: string
  icon: LucideIcon
  /** Streaming endpoint, relative to the API base. */
  endpoint: string

  input: {
    /** What the default input bar offers; may depend on config (e.g. a voice-mode switch). */
    capabilities: InputCapabilities | ((config: TConfig) => InputCapabilities)
    placeholder: string
    emptyTitle: string
    suggestions: string[]
    parse: InputParser<TConfig>
    /** Replaces the whole input bar. */
    Component?: ComponentType<InputComponentProps>
  }

  output: {
    parse: OutputParser<TConfig>
    /** Renderers by display kind; they win over the built-ins. */
    renderers: Record<string, DisplayRenderer>
    /** Renderers for custom message parts, by part name. */
    parts: Record<string, ComponentType<MessagePartProps>>
    /** Replaces the whole output panel. */
    Panel?: ComponentType<PanelProps<TConfig>>
    panelMode: PanelMode
  }

  config: {
    defaults: TConfig
    /** Settings UI; without one the agent has no settings button. */
    Panel?: ComponentType<ConfigPanelProps<TConfig>>
  }
}

// oxlint-disable-next-line typescript/no-explicit-any -- registries hold agents of any config type
export type AnyAgentProfile = AgentProfile<any>
