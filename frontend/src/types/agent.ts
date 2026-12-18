import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'

/**
 * One item shown in the right-hand display panel.
 * The backend sends it as an SSE `display` event; sending the same `id` again updates it in place.
 */
export interface DisplayItem<TData = unknown> {
  id: string
  /** Picks the renderer: built-ins are markdown | code | json | html | image; agents can add their own. */
  kind: string
  title: string
  data: TData
}

export interface DisplayRendererProps<TData = unknown> {
  item: DisplayItem<TData>
}

// oxlint-disable-next-line typescript/no-explicit-any -- each renderer narrows its own data type
export type DisplayRenderer = ComponentType<DisplayRendererProps<any>>

/** Normalised events parsed from an agent's SSE stream. */
export type AgentEvent = { type: 'token'; text: string } | { type: 'display'; item: DisplayItem }

/**
 * The contract every agent implements. The layout (sidebar / chat / display) is shared;
 * an agent only describes itself and, optionally, how to render its own display kinds.
 */
export interface AgentDefinition {
  id: string
  name: string
  description: string
  icon: LucideIcon
  /** SSE endpoint that accepts `{ messages }` and streams `token` / `display` / `done` events. */
  endpoint: string
  placeholder: string
  emptyTitle: string
  suggestions: string[]
  /** Extra or overriding renderers for the display panel, keyed by `DisplayItem.kind`. */
  displayRenderers?: Record<string, DisplayRenderer>
}

type AgentConfig = Pick<AgentDefinition, 'id' | 'name' | 'icon' | 'endpoint'> &
  Partial<AgentDefinition>

/** Fills defaults so a new agent only has to state what is different about it. */
export function defineAgent(config: AgentConfig): AgentDefinition {
  return {
    description: '',
    placeholder: `Message ${config.name}…`,
    emptyTitle: `How can ${config.name} help?`,
    suggestions: [],
    ...config,
  }
}
