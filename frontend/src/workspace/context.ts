import { createContext } from 'react'
import type { AgentChat } from '@/core/useAgentChat'
import type { AnyAgentProfile, DisplayItem, PanelMode } from '@/core/types'
import type { Project, UserAgent } from '@/types/project'

export interface Workspace {
  /** The user's projects, newest first. */
  projects: Project[]
  /** Every agent the user added, across all projects. */
  agents: UserAgent[]
  /** True until projects and agents have loaded the first time. */
  loading: boolean
  /** The last failed project/agent request, shown in the sidebar. */
  error: string | null
  createProject: (name: string) => Promise<void>
  deleteProject: (id: string) => Promise<void>
  /** Adds an agent from the registry to a project and opens it. */
  addAgent: (projectId: string, agentKey: string) => Promise<void>
  deleteAgent: (id: string) => Promise<void>

  /** The open agent; null shows the home screen. */
  activeAgent: UserAgent | null
  /** The open agent's profile; null when none is open or this frontend does not know it. */
  agent: AnyAgentProfile | null
  openAgent: (id: string | null) => void

  /** The open agent's settings (its profile defaults merged with what the user saved). */
  config: unknown
  setConfig: (next: unknown) => void

  chat: AgentChat
  /** Starts a fresh conversation with the current agent. */
  newChat: () => void

  sidebarOpen: boolean
  toggleSidebar: () => void

  /** Whether the output panel is shown, and how wide. */
  panelOpen: boolean
  panelMode: PanelMode
  setPanelMode: (mode: PanelMode) => void
  openPanel: () => void
  /** The display the default panel shows. */
  activeDisplay: DisplayItem | null
  openDisplay: (id: string) => void
  /** Closes the output panel. */
  closeDisplay: () => void
  /** The open agent's panel state (kept while switching agents). */
  panelState: unknown
  setPanelState: (state: unknown) => void
}

export const WorkspaceContext = createContext<Workspace | null>(null)
