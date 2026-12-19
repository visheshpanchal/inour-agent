import { useMemo } from 'react'
import { removeDisplay, upsertDisplay } from '@/core/chatState'
import type { PanelApi } from '@/core/types'
import { useWorkspace } from '@/hooks/useWorkspace'

/** What the open agent's output panel can read and do; null when no agent is open. */
export function usePanelApi(): PanelApi | null {
  const ws = useWorkspace()
  const { agent, activeAgent, chat } = ws

  return useMemo(() => {
    if (!agent || !activeAgent) return null
    return {
      agent,
      userAgent: activeAgent,
      messages: chat.messages,
      displays: chat.displays,
      isStreaming: chat.isStreaming,
      activeDisplay: ws.activeDisplay,
      openDisplay: ws.openDisplay,
      upsertDisplay: (item) => chat.update((s) => upsertDisplay(s, item)),
      removeDisplay: (id) => chat.update((s) => removeDisplay(s, id)),
      send: (input) => void chat.send(input),
      config: ws.config,
      setConfig: ws.setConfig,
      mode: ws.panelMode,
      setMode: ws.setPanelMode,
      close: ws.closeDisplay,
      state: ws.panelState,
      setState: ws.setPanelState,
    }
  }, [agent, activeAgent, chat, ws])
}
