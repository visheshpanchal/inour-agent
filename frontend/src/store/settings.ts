/**
 * User settings, kept in localStorage: app-wide preferences and each agent's settings.
 *
 * To add an app setting: add it to AppSettings and DEFAULT_APP_SETTINGS. Saved settings from
 * before it existed get the default automatically (see `merge`), so no migration is needed.
 * To keep settings on the server instead, replace `storage` with one that calls the API.
 */
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export interface AppSettings {
  /** Desktop only: start with the sidebar closed. Remembered when the user toggles it. */
  sidebarCollapsed: boolean
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  sidebarCollapsed: false,
}

export interface SettingsState {
  app: AppSettings
  /** Each agent's saved settings, by user agent id. Read them with `agentConfig`. */
  agentConfigs: Record<string, unknown>

  setAppSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void
  setAgentConfig: (userAgentId: string, value: unknown) => void
  removeAgentConfig: (userAgentId: string) => void
}

/** An agent's settings: its profile defaults, overridden by what the user saved. */
export function agentConfig<T>(saved: unknown, defaults: T): T {
  return saved && typeof saved === 'object' ? { ...defaults, ...(saved as Partial<T>) } : defaults
}

type Persisted = Partial<Pick<SettingsState, 'app' | 'agentConfigs'>>

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      app: DEFAULT_APP_SETTINGS,
      agentConfigs: {},

      setAppSetting: (key, value) => set((s) => ({ app: { ...s.app, [key]: value } })),

      setAgentConfig: (userAgentId, value) =>
        set((s) => ({ agentConfigs: { ...s.agentConfigs, [userAgentId]: value } })),

      removeAgentConfig: (userAgentId) =>
        set((s) => {
          const { [userAgentId]: _removed, ...rest } = s.agentConfigs
          return { agentConfigs: rest }
        }),
    }),
    {
      name: 'inour:settings',
      // Bump with a `migrate` when a setting is renamed or changes meaning.
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ app, agentConfigs }) => ({ app, agentConfigs }),
      // Saved app settings win, but settings added since they were saved keep their defaults.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Persisted
        return {
          ...current,
          app: { ...DEFAULT_APP_SETTINGS, ...saved.app },
          agentConfigs: saved.agentConfigs ?? {},
        }
      },
    },
  ),
)
