import type { AnyAgentProfile } from '@/core/types'
import { tutorAgent } from './tutor'

/**
 * Register new agents here. `id` must match the agent's `agent_key` in the backend's
 * agent registry (backend/app/agents/registry.py).
 */
export const AGENTS: AnyAgentProfile[] = [tutorAgent]

export function findAgent(id: string): AnyAgentProfile | undefined {
  return AGENTS.find((a) => a.id === id)
}
