import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadConfig, saveConfig } from '@/core/config'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('agent config store', () => {
  it('returns the defaults when nothing is saved', () => {
    expect(loadConfig('a1', { level: 1 })).toEqual({ level: 1 })
  })

  it('merges saved values over the defaults, per agent', () => {
    saveConfig('a1', { level: 3 })
    expect(loadConfig('a1', { level: 1, voice: false })).toEqual({ level: 3, voice: false })
    expect(loadConfig('a2', { level: 1 })).toEqual({ level: 1 })
  })

  it('falls back to the defaults on unreadable storage', () => {
    localStorage.setItem('inour:agent-config:a1', '{broken')
    expect(loadConfig('a1', { level: 1 })).toEqual({ level: 1 })
  })

  it('ignores a failing save', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(() => saveConfig('a1', { level: 2 })).not.toThrow()
  })
})
