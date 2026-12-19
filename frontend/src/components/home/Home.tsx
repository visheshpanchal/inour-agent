import { PanelLeftOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/hooks/useWorkspace'

/** Shown in the middle column when no agent is open. */
export function Home() {
  const { sidebarOpen, toggleSidebar } = useWorkspace()

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center px-4">
        {!sidebarOpen && (
          <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} aria-label="Open sidebar">
            <PanelLeftOpen />
          </Button>
        )}
      </header>
      <main className="flex flex-1 items-center justify-center pb-14">
        <h1 className="text-7xl font-semibold tracking-tight text-foreground/90 select-none sm:text-8xl">
          Inour
        </h1>
      </main>
    </div>
  )
}
