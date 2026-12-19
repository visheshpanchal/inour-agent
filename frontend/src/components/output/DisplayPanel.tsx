import { Maximize2, Minimize2, X } from 'lucide-react'
import { renderDisplay, FULL_BLEED_KINDS } from '@/components/display/registry'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import type { PanelProps } from '@/core/types'
import { cn } from '@/lib/utils'

/** The default output panel: one tab per display, drawn by the agent's or built-in renderers. */
export function DisplayPanel({ api }: PanelProps) {
  const { activeDisplay } = api
  if (!activeDisplay) return null

  const content = renderDisplay(activeDisplay, api.agent.output.renderers, api)
  const wide = api.mode !== 'side'

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {api.displays.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => api.openDisplay(d.id)}
              className={cn(
                'max-w-48 shrink-0 truncate rounded-md px-2.5 py-1 text-sm transition-colors',
                d.id === activeDisplay.id
                  ? 'bg-muted font-medium'
                  : 'text-muted-foreground hover:bg-muted/60',
              )}
            >
              {d.title}
            </button>
          ))}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="max-lg:hidden"
          onClick={() => api.setMode(wide ? 'side' : 'wide')}
          aria-label={wide ? 'Shrink panel' : 'Expand panel'}
        >
          {wide ? <Minimize2 /> : <Maximize2 />}
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={api.close} aria-label="Close panel">
          <X />
        </Button>
      </header>
      <div className="min-h-0 flex-1">
        {FULL_BLEED_KINDS.has(activeDisplay.kind) ? (
          content
        ) : (
          <ScrollArea className="h-full">{content}</ScrollArea>
        )}
      </div>
    </div>
  )
}
