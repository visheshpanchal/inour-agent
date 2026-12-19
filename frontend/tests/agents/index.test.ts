import { describe, expect, it } from 'vitest'
import { AGENTS, findAgent } from '@/agents'
import { tutorAgent } from '@/agents/tutor'

describe('agents registry', () => {
  it('has the tutor', () => {
    expect(AGENTS[0]).toBe(tutorAgent)
  })

  it('has unique ids', () => {
    const ids = AGENTS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('finds an agent by id, or undefined', () => {
    expect(findAgent('tutor')).toBe(tutorAgent)
    expect(findAgent('does-not-exist')).toBeUndefined()
  })

  it('tutor is text-only, talks to /chat and offers suggestions', () => {
    expect(tutorAgent.endpoint).toBe('/chat')
    expect(tutorAgent.input.capabilities).toEqual({})
    expect(tutorAgent.input.suggestions.length).toBeGreaterThan(0)
  })
})
