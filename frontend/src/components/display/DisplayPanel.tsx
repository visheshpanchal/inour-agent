import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useWorkspace } from '@/hooks/useWorkspace'
import { cn } from '@/lib/utils'
import { renderDisplay } from './registry'

export function DisplayPanel() {
  const { agent, chat, activeDisplay, openDisplay, closeDisplay } = useWorkspace()
  if (!activeDisplay) return null

  const content = renderDisplay(activeDisplay, agent.displayRenderers)
  const fillsPanel = activeDisplay.kind === 'html'

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {chat.displays.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => openDisplay(d.id)}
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
        <Button variant="ghost" size="icon-sm" onClick={closeDisplay} aria-label="Close panel">
          <X />
        </Button>
      </header>
      <div className="min-h-0 flex-1">
        {fillsPanel ? (
          content
        ) : (
          <ScrollArea className="h-full">
            {content}
          </ScrollArea>
        )}
      </div>
    </div>
  )
}
