import {
  Bot,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  LogOut,
  PanelLeftClose,
  Plus,
  Settings,
  Trash2,
} from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { findAgent } from '@/agents'
import { AgentPicker } from '@/components/agents/AgentPicker'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useAuth } from '@/hooks/useAuth'
import { useWorkspace } from '@/hooks/useWorkspace'
import { cn } from '@/lib/utils'
import type { Project } from '@/types/project'

export function Sidebar() {
  const { projects, loading, error, createProject, toggleSidebar, addAgent } = useWorkspace()
  const { user, logout } = useAuth()
  const [creating, setCreating] = useState(false)
  const [pickerFor, setPickerFor] = useState<Project | null>(null)

  return (
    <div className="flex h-full flex-col text-sidebar-foreground">
      <header className="flex h-14 shrink-0 items-center justify-between px-3">
        <span className="font-semibold">Inour</span>
        <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} aria-label="Close sidebar">
          <PanelLeftClose />
        </Button>
      </header>

      <div className="px-2">
        <SidebarItem icon={<FolderPlus />} onClick={() => setCreating(true)}>
          New project
        </SidebarItem>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <SidebarSection title="Projects">
          {creating && (
            <NewProjectForm onDone={() => setCreating(false)} onCreate={createProject} />
          )}
          {projects.map((p) => (
            <ProjectItem key={p.id} project={p} onAddAgent={() => setPickerFor(p)} />
          ))}
          {!loading && !creating && projects.length === 0 && (
            <p className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
              <FolderOpen className="size-4" /> No projects yet
            </p>
          )}
          {error && <p className="px-2 py-1.5 text-xs text-destructive">{error}</p>}
        </SidebarSection>
      </ScrollArea>

      <AgentPicker
        open={pickerFor !== null}
        onOpenChange={(open) => !open && setPickerFor(null)}
        projectName={pickerFor?.name}
        onPick={(key) => pickerFor && void addAgent(pickerFor.id, key).catch(() => {})}
      />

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

function NewProjectForm({
  onCreate,
  onDone,
}: {
  onCreate: (name: string) => Promise<void>
  onDone: () => void
}) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return onDone()
    setBusy(true)
    try {
      await onCreate(name.trim())
      onDone()
    } catch {
      setBusy(false) // the error shows under the list; keep the name so it can be retried
    }
  }

  return (
    <form onSubmit={submit} className="px-1 py-0.5">
      <Input
        autoFocus
        value={name}
        disabled={busy}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => !name.trim() && onDone()}
        onKeyDown={(e) => e.key === 'Escape' && onDone()}
        placeholder="Project name"
        aria-label="Project name"
        maxLength={100}
      />
    </form>
  )
}

function ProjectItem({ project, onAddAgent }: { project: Project; onAddAgent: () => void }) {
  const { agents, activeAgent, openAgent, deleteProject, deleteAgent } = useWorkspace()
  const [expanded, setExpanded] = useState(true)
  const projectAgents = agents.filter((a) => a.project_id === project.id)

  return (
    <div>
      <Row
        actions={
          <>
            <RowAction label={`Add agent to ${project.name}`} onClick={onAddAgent}>
              <Plus />
            </RowAction>
            <RowAction
              label={`Delete ${project.name}`}
              onClick={() => {
                if (confirm(`Delete "${project.name}" and its agents?`)) {
                  void deleteProject(project.id).catch(() => {})
                }
              }}
            >
              <Trash2 />
            </RowAction>
          </>
        }
      >
        <SidebarItem
          icon={<ChevronRight className={cn('transition-transform', expanded && 'rotate-90')} />}
          onClick={() => setExpanded((e) => !e)}
          title={project.description || project.name}
          ariaExpanded={expanded}
        >
          {project.name}
        </SidebarItem>
      </Row>

      {expanded && (
        <div className="ml-4 flex flex-col gap-0.5 border-l border-sidebar-border pl-1">
          {projectAgents.map((a) => {
            const Icon = findAgent(a.agent_key)?.icon ?? Bot
            return (
              <Row
                key={a.id}
                actions={
                  <RowAction
                    label={`Remove ${a.name}`}
                    onClick={() => void deleteAgent(a.id).catch(() => {})}
                  >
                    <Trash2 />
                  </RowAction>
                }
              >
                <SidebarItem icon={<Icon />} active={a.id === activeAgent?.id} onClick={() => openAgent(a.id)}>
                  {a.name}
                </SidebarItem>
              </Row>
            )
          })}
          {projectAgents.length === 0 && (
            <SidebarItem icon={<Plus />} onClick={onAddAgent} muted>
              Add agent
            </SidebarItem>
          )}
        </div>
      )}
    </div>
  )
}

/** A sidebar item with buttons that appear on hover or focus. */
function Row({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <div className="group/row relative">
      {children}
      <div className="absolute inset-y-0 right-1 hidden items-center gap-0.5 group-focus-within/row:flex group-hover/row:flex">
        {actions}
      </div>
    </div>
  )
}

function RowAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Button variant="ghost" size="icon-xs" onClick={onClick} aria-label={label} title={label}>
      {children}
    </Button>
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
  muted?: boolean
  onClick?: () => void
  title?: string
  ariaExpanded?: boolean
}

export function SidebarItem({ icon, children, active, muted, onClick, title, ariaExpanded }: ItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-expanded={ariaExpanded}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors [&_svg]:size-4 [&_svg]:shrink-0',
        active
          ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
          : 'hover:bg-sidebar-accent/60',
        muted && 'text-muted-foreground',
      )}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  )
}
