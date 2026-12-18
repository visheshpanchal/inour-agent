import { describe, expect, it } from 'vitest'
import { AGENTS, getAgent } from '.'
import { tutorAgent } from './tutor'

describe('agents registry', () => {
  it('has the tutor as the default agent', () => {
    expect(AGENTS[0]).toBe(tutorAgent)
  })

  it('has unique ids', () => {
    const ids = AGENTS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('finds an agent by id', () => {
    expect(getAgent('tutor')).toBe(tutorAgent)
  })

  it('falls back to the default agent for unknown ids', () => {
    expect(getAgent('does-not-exist')).toBe(AGENTS[0])
  })

  it('tutor talks to the chat endpoint and offers suggestions', () => {
    expect(tutorAgent.endpoint).toBe('/api/chat')
    expect(tutorAgent.suggestions.length).toBeGreaterThan(0)
  })
})
