import { Outlet } from 'react-router'
import { PanelHost } from '@/components/output/PanelHost'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { useWorkspace } from '@/hooks/useWorkspace'
import { cn } from '@/lib/utils'

const PANEL_WIDTH = {
  side: 'w-[min(50%,48rem)]',
  wide: 'w-[min(72%,80rem)]',
  full: 'flex-1',
} as const

/**
 * The fixed layout every agent uses:
 *   left = sidebar (projects and their agents)
 *   middle = the route's screen: chat with the open agent, or the Inour home screen (routes.tsx)
 *   right = the agent's output panel; its mode sets the width, 'full' replaces the chat
 * Below md the sidebar overlays the chat; below lg the panel covers it.
 */
export function AppShell() {
  const { sidebarOpen, toggleSidebar, agent, activeDisplay, panelOpen, panelMode } = useWorkspace()
  const showPanel = panelOpen && !!agent && (!!agent.output.Panel || !!activeDisplay)
  const fullPanel = showPanel && panelMode === 'full'

  return (
    <div className="relative flex h-dvh overflow-hidden">
      {sidebarOpen && (
        <>
          <div
            className="fixed inset-0 z-10 bg-black/30 md:hidden"
            onClick={toggleSidebar}
            aria-hidden
          />
          <aside className="z-20 w-64 shrink-0 border-r border-sidebar-border bg-sidebar max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:shadow-lg">
            <Sidebar />
          </aside>
        </>
      )}

      <section className={cn('min-w-0 flex-1', fullPanel && 'hidden')}>
        <Outlet />
      </section>

      {showPanel && (
        <aside
          className={cn(
            'z-30 shrink-0 border-l bg-background max-lg:fixed max-lg:inset-0 max-lg:w-full',
            PANEL_WIDTH[panelMode],
          )}
        >
          <PanelHost />
        </aside>
      )}
    </div>
  )
}
