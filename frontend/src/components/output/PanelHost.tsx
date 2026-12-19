import { DisplayPanel } from './DisplayPanel'
import { usePanelApi } from './usePanelApi'

/** Builds the panel API for the open agent and renders its panel (or the default one). */
export function PanelHost() {
  const api = usePanelApi()
  if (!api) return null
  const Panel = api.agent.output.Panel ?? DisplayPanel
  return <Panel api={api} />
}
