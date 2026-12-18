import { ChatWindow } from '@/components/chat/ChatWindow'
import { DisplayPanel } from '@/components/display/DisplayPanel'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { useWorkspace } from '@/hooks/useWorkspace'

/**
 * The fixed three-column layout every agent uses:
 *   left = sidebar (navigation, projects, settings)
 *   middle = chat with the active agent
 *   right = display panel for what the agent produces (opens on demand)
 * Below md the sidebar overlays the chat; below lg the display panel covers it.
 */
export function AppShell() {
  const { sidebarOpen, toggleSidebar, activeDisplay } = useWorkspace()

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

      <section className="min-w-0 flex-1">
        <ChatWindow />
      </section>

      {activeDisplay && (
        <aside className="z-30 w-[min(50%,48rem)] shrink-0 border-l bg-background max-lg:fixed max-lg:inset-0 max-lg:w-full">
          <DisplayPanel />
        </aside>
      )}
    </div>
  )
}
