/**
 * Per-agent settings, keyed by the user's agent id. Stored in the browser for now;
 * swap these two functions to persist them on the server instead.
 */
const key = (userAgentId: string) => `inour:agent-config:${userAgentId}`

export function loadConfig<T>(userAgentId: string, defaults: T): T {
  try {
    const raw = localStorage.getItem(key(userAgentId))
    return raw ? { ...defaults, ...(JSON.parse(raw) as Partial<T>) } : defaults
  } catch {
    return defaults
  }
}

export function saveConfig<T>(userAgentId: string, value: T): void {
  try {
    localStorage.setItem(key(userAgentId), JSON.stringify(value))
  } catch {
    // Storage full or blocked: settings still apply for this session.
  }
}
