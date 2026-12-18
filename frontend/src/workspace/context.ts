import { createContext } from 'react'
import type { useChat } from '@/hooks/useChat'
import type { AgentDefinition, DisplayItem } from '@/types/agent'

export interface Workspace {
  agent: AgentDefinition
  selectAgent: (id: string) => void
  chat: ReturnType<typeof useChat>
  /** Starts a fresh conversation with the current agent. */
  newChat: () => void

  sidebarOpen: boolean
  toggleSidebar: () => void

  /** The item shown in the right panel; null means the panel is closed. */
  activeDisplay: DisplayItem | null
  openDisplay: (id: string) => void
  closeDisplay: () => void
}

export const WorkspaceContext = createContext<Workspace | null>(null)
