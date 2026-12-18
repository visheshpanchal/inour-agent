import { FolderOpen, LogOut, PanelLeftClose, Plus, Settings } from 'lucide-react'
import type { ReactNode } from 'react'
import { AGENTS } from '@/agents'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useAuth } from '@/hooks/useAuth'
import { useWorkspace } from '@/hooks/useWorkspace'
import { cn } from '@/lib/utils'

export function Sidebar() {
  const { agent, selectAgent, newChat, toggleSidebar } = useWorkspace()
  const { user, logout } = useAuth()

  return (
    <div className="flex h-full flex-col text-sidebar-foreground">
      <header className="flex h-14 shrink-0 items-center justify-between px-3">
        <span className="font-semibold">Inour</span>
        <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} aria-label="Close sidebar">
          <PanelLeftClose />
        </Button>
      </header>

      <div className="px-2">
        <SidebarItem icon={<Plus />} onClick={newChat}>
          New chat
        </SidebarItem>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <SidebarSection title="Agents">
          {AGENTS.map((a) => (
            <SidebarItem
              key={a.id}
              icon={<a.icon />}
              active={a.id === agent.id}
              onClick={() => selectAgent(a.id)}
              title={a.description}
            >
              {a.name}
            </SidebarItem>
          ))}
        </SidebarSection>

        <SidebarSection title="Projects">
          <p className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
            <FolderOpen className="size-4" /> No projects yet
          </p>
        </SidebarSection>
      </ScrollArea>

      <footer className="border-t border-sidebar-border p-2">
        <SidebarItem icon={<Settings />}>Settings</SidebarItem>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <Avatar size="sm">
            <AvatarFallback className="text-xs">{initials(user?.name ?? '')}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-medium">{user?.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => void logout()} aria-label="Log out" title="Log out">
            <LogOut />
          </Button>
        </div>
      </footer>
    </div>
  )
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase() || '?'
}

export function SidebarSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="px-2 pt-4">
      <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">{title}</h3>
      <div className="flex flex-col gap-0.5">{children}</div>
    </section>
  )
}

interface ItemProps {
  icon: ReactNode
  children: ReactNode
  active?: boolean
  onClick?: () => void
  title?: string
}

export function SidebarItem({ icon, children, active, onClick, title }: ItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors [&_svg]:size-4 [&_svg]:shrink-0',
        active
          ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
          : 'hover:bg-sidebar-accent/60',
      )}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  )
}
