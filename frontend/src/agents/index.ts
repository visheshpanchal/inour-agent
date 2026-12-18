import type { AgentDefinition } from '@/types/agent'
import { tutorAgent } from './tutor'

/** Register new agents here. The first one is the default. */
export const AGENTS: AgentDefinition[] = [tutorAgent]

export function getAgent(id: string): AgentDefinition {
  return AGENTS.find((a) => a.id === id) ?? AGENTS[0]
}
