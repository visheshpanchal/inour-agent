import { Bot } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { defineAgent } from './agent'

describe('defineAgent', () => {
  const base = { id: 'x', name: 'Xavier', icon: Bot, endpoint: '/api/x' }

  it('fills defaults from the agent name', () => {
    expect(defineAgent(base)).toEqual({
      ...base,
      description: '',
      placeholder: 'Message Xavier…',
      emptyTitle: 'How can Xavier help?',
      suggestions: [],
    })
  })

  it('lets explicit values override defaults', () => {
    const agent = defineAgent({ ...base, placeholder: 'Type', suggestions: ['a'] })
    expect(agent.placeholder).toBe('Type')
    expect(agent.suggestions).toEqual(['a'])
    expect(agent.emptyTitle).toBe('How can Xavier help?')
  })
})
