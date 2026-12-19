import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { useDataStore } from '@/store/data'
import { useSettingsStore } from '@/store/settings'

afterEach(() => {
  cleanup()
  // Stores are module singletons: start every test with empty ones and empty storage.
  useDataStore.getState().reset()
  useSettingsStore.setState(useSettingsStore.getInitialState(), true)
  localStorage.clear()
  // <App /> uses the real browser URL: every test starts at /.
  window.history.replaceState(null, '', '/')
})

// jsdom lacks these browser APIs that the app (or Base UI) touches.
Element.prototype.scrollIntoView = vi.fn()

// Default to a narrow (mobile) viewport; tests spy on this to simulate desktop.
{
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

if (!Element.prototype.getAnimations) {
  Element.prototype.getAnimations = () => []
}
