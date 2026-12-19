import { describe, expect, it } from 'vitest'
import { agentConfig, DEFAULT_APP_SETTINGS, useSettingsStore } from '@/store/settings'

const store = () => useSettingsStore.getState()
const saved = () => JSON.parse(localStorage.getItem('inour:settings')!) as { state: unknown; version: number }

describe('settings store', () => {
  it('starts with the default app settings and no agent settings', () => {
    expect(store().app).toEqual(DEFAULT_APP_SETTINGS)
    expect(store().agentConfigs).toEqual({})
  })

  it('saves app settings and agent settings to storage', () => {
    store().setAppSetting('sidebarCollapsed', true)
    store().setAgentConfig('a1', { level: 3 })
    expect(saved()).toEqual({
      version: 1,
      state: { app: { sidebarCollapsed: true }, agentConfigs: { a1: { level: 3 } } },
    })
  })

  it('removes one agent’s settings', () => {
    store().setAgentConfig('a1', { level: 3 })
    store().setAgentConfig('a2', { level: 1 })
    store().removeAgentConfig('a1')
    expect(store().agentConfigs).toEqual({ a2: { level: 1 } })
  })

  it('restores saved settings, giving settings added since then their defaults', async () => {
    // Saved before any app setting existed.
    localStorage.setItem('inour:settings', JSON.stringify({ version: 1, state: { app: {}, agentConfigs: { a1: { level: 2 } } } }))
    await useSettingsStore.persist.rehydrate()
    expect(store().app).toEqual(DEFAULT_APP_SETTINGS)
    expect(store().agentConfigs).toEqual({ a1: { level: 2 } })

    localStorage.setItem('inour:settings', JSON.stringify({ version: 1, state: {} }))
    await useSettingsStore.persist.rehydrate()
    expect(store().agentConfigs).toEqual({})
  })
})

describe('agentConfig', () => {
  it('merges saved settings over the profile defaults', () => {
    expect(agentConfig({ level: 3 }, { level: 1, voice: false })).toEqual({ level: 3, voice: false })
  })

  it('uses the defaults when nothing usable was saved', () => {
    expect(agentConfig(undefined, { level: 1 })).toEqual({ level: 1 })
    expect(agentConfig('broken', { level: 1 })).toEqual({ level: 1 })
  })
})
