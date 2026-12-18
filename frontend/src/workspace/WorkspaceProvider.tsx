import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { AGENTS, getAgent } from '@/agents'
import { useChat } from '@/hooks/useChat'
import type { DisplayItem } from '@/types/agent'
import { WorkspaceContext, type Workspace } from './context'

const isDesktop = () => window.matchMedia('(min-width: 768px)').matches

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [agentId, setAgentId] = useState(AGENTS[0].id)
  const [sidebarOpen, setSidebarOpen] = useState(isDesktop)
  const [activeDisplayId, setActiveDisplayId] = useState<string | null>(null)

  const agent = getAgent(agentId)
  // A new display from the agent opens the panel, like an artifact in Claude.
  const onDisplay = useCallback((item: DisplayItem) => setActiveDisplayId(item.id), [])
  const chat = useChat({ endpoint: agent.endpoint, onDisplay })
  const { reset } = chat

  const newChat = useCallback(() => {
    reset()
    setActiveDisplayId(null)
  }, [reset])

  const selectAgent = useCallback(
    (id: string) => {
      if (id === agentId) return
      newChat()
      setAgentId(id)
    },
    [agentId, newChat],
  )

  const value = useMemo<Workspace>(
    () => ({
      agent,
      selectAgent,
      chat,
      newChat,
      sidebarOpen,
      toggleSidebar: () => setSidebarOpen((o) => !o),
      activeDisplay: chat.displays.find((d) => d.id === activeDisplayId) ?? null,
      openDisplay: setActiveDisplayId,
      closeDisplay: () => setActiveDisplayId(null),
    }),
    [agent, selectAgent, chat, newChat, sidebarOpen, activeDisplayId],
  )

  return <WorkspaceContext value={value}>{children}</WorkspaceContext>
}
