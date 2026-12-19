import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useWorkspace } from '@/hooks/useWorkspace'

/** The open agent's settings, drawn by its profile's config panel. */
export function ConfigDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { agent, activeAgent, config, setConfig } = useWorkspace()
  const Panel = agent?.config.Panel
  if (!Panel || !activeAgent) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-4">
        <DialogTitle className="mb-3">{activeAgent.name} settings</DialogTitle>
        <Panel value={config} onChange={setConfig} />
      </DialogContent>
    </Dialog>
  )
}
