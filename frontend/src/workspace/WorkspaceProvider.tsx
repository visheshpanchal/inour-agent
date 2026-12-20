import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { useMatch, useNavigate } from 'react-router'
import { AGENTS, findAgent } from '@/agents'
import type { DisplayItem, PanelMode } from '@/core/types'
import { useAgentChat } from '@/core/useAgentChat'
import { AGENT_ROUTE, paths } from '@/paths'
import { useDataStore } from '@/store/data'
import { agentConfig, useSettingsStore } from '@/store/settings'
import { WorkspaceContext, type Workspace } from './context'

const isDesktop = () => window.matchMedia('(min-width: 768px)').matches

/**
 * Session state for the signed-in user: the open agent, its chat and the panel.
 * The open agent is the URL's (/agents/:agentId), so back/forward, reload and links all work.
 * Projects and agents come from the data store (cached), settings from the settings store.
 * Must be inside a router.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const projects = useDataStore((s) => s.projects)
  const agents = useDataStore((s) => s.agents)
  // Loading only until there is data: a background refresh of cached data shows no spinner.
  const loading = useDataStore((s) => s.fetchedAt === null && s.error === null)
  const fetching = useDataStore((s) => s.fetching)
  const error = useDataStore((s) => s.error)
  const setAppSetting = useSettingsStore((s) => s.setAppSetting)
  const setAgentConfig = useSettingsStore((s) => s.setAgentConfig)
  const removeAgentConfig = useSettingsStore((s) => s.removeAgentConfig)

  const navigate = useNavigate()
  const activeAgentId = useMatch(AGENT_ROUTE)?.params.agentId ?? null
  const [sidebarOpen, setSidebarOpen] = useState(
    () => isDesktop() && !useSettingsStore.getState().app.sidebarCollapsed,
  )

  const [panelOpen, setPanelOpen] = useState(false)
  const [modeOverride, setModeOverride] = useState<PanelMode | null>(null)
  const [activeDisplayId, setActiveDisplayId] = useState<string | null>(null)
  const [panelStates, setPanelStates] = useState<Record<string, unknown>>({})
  const savedConfig = useSettingsStore((s) => (activeAgentId ? s.agentConfigs[activeAgentId] : undefined))

  // Asks the server only when the cache is empty or stale.
  useEffect(() => {
    void useDataStore.getState().load()
  }, [])

  const activeAgent = agents.find((a) => a.id === activeAgentId) ?? null
  const agent = activeAgent ? (findAgent(activeAgent.agent_key) ?? null) : null

  const config = useMemo(
    () => (activeAgentId && agent ? agentConfig(savedConfig, agent.config.defaults) : {}),
    [activeAgentId, agent, savedConfig],
  )

  const setConfig = useCallback(
    (next: unknown) => {
      if (activeAgentId) setAgentConfig(activeAgentId, next)
    },
    [activeAgentId, setAgentConfig],
  )

  const toggleSidebar = useCallback(() => {
    const next = !sidebarOpen
    setSidebarOpen(next)
    // Remembered on desktop only: on mobile the sidebar is an overlay that starts closed.
    if (isDesktop()) setAppSetting('sidebarCollapsed', !next)
  }, [sidebarOpen, setAppSetting])

  // A new or changed display opens the panel on it, like an artifact in Claude.
  const onDisplay = useCallback((item: DisplayItem) => {
    setActiveDisplayId(item.id)
    setPanelOpen(true)
  }, [])
  const chat = useAgentChat({ profile: agent ?? AGENTS[0], userAgent: activeAgent, config, onDisplay })
  const { reset } = chat

  const newChat = useCallback(() => {
    reset()
    setActiveDisplayId(null)
    setPanelOpen(false)
  }, [reset])

  // Another agent opened (link, sidebar, back/forward): start its chat fresh, in its own panel mode.
  // A layout effect, so the previous agent's chat is never painted under the new agent.
  // TODO: load this agent's history (GET /agents/{id}) once the backend stores it.
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the URL changes outside our handlers (back/forward, links), and the reset aborts the running stream, a side effect that cannot run during render
    newChat()
    setModeOverride(null)
  }, [activeAgentId, newChat])

  const openAgent = useCallback(
    (id: string | null) => {
      if (id !== activeAgentId) void navigate(id ? paths.agent(id) : paths.home)
    },
    [activeAgentId, navigate],
  )

  // A URL naming an agent the user does not have (deleted, someone else's, mistyped) leads Home,
  // once the agent list is known to be current.
  useEffect(() => {
    if (activeAgentId && !activeAgent && !loading && !fetching) void navigate(paths.home, { replace: true })
  }, [activeAgentId, activeAgent, loading, fetching, navigate])

  const createProject = useCallback(async (name: string) => {
    await useDataStore.getState().createProject(name)
  }, [])

  const deleteProject = useCallback(
    async (id: string) => {
      const gone = agents.filter((a) => a.project_id === id).map((a) => a.id)
      await useDataStore.getState().deleteProject(id)
      gone.forEach(removeAgentConfig)
      if (activeAgent?.project_id === id) void navigate(paths.home, { replace: true })
    },
    [agents, activeAgent, navigate, removeAgentConfig],
  )

  const addAgent = useCallback(
    async (projectId: string, agentKey: string) => {
      const created = await useDataStore.getState().addAgent(projectId, agentKey)
      void navigate(paths.agent(created.id))
    },
    [navigate],
  )

  const deleteAgent = useCallback(
    async (id: string) => {
      await useDataStore.getState().deleteAgent(id)
      removeAgentConfig(id)
      if (id === activeAgentId) void navigate(paths.home, { replace: true })
    },
    [activeAgentId, navigate, removeAgentConfig],
  )

  const setPanelState = useCallback(
    (state: unknown) => {
      if (activeAgentId) setPanelStates((all) => ({ ...all, [activeAgentId]: state }))
    },
    [activeAgentId],
  )

  const value = useMemo<Workspace>(
    () => ({
      projects,
      agents,
      loading,
      error,
      createProject,
      deleteProject,
      addAgent,
      deleteAgent,
      activeAgent,
      agent,
      openAgent,
      config,
      setConfig,
      chat,
      newChat,
      sidebarOpen,
      toggleSidebar,
      panelOpen,
      panelMode: modeOverride ?? agent?.output.panelMode ?? 'side',
      setPanelMode: setModeOverride,
      openPanel: () => setPanelOpen(true),
      activeDisplay: chat.displays.find((d) => d.id === activeDisplayId) ?? null,
      openDisplay: (id: string) => {
        setActiveDisplayId(id)
        setPanelOpen(true)
      },
      closeDisplay: () => setPanelOpen(false),
      panelState: activeAgentId ? panelStates[activeAgentId] : undefined,
      setPanelState,
    }),
    [
      projects,
      agents,
      loading,
      error,
      createProject,
      deleteProject,
      addAgent,
      deleteAgent,
      activeAgent,
      agent,
      openAgent,
      config,
      setConfig,
      chat,
      newChat,
      sidebarOpen,
      toggleSidebar,
      panelOpen,
      modeOverride,
      activeDisplayId,
      activeAgentId,
      panelStates,
      setPanelState,
    ],
  )

  return <WorkspaceContext value={value}>{children}</WorkspaceContext>
}
