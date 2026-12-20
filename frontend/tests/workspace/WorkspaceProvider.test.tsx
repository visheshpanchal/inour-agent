import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/auth/AuthProvider'
import type { ConfigPanelProps, DisplayRendererProps, PanelProps } from '@/core/types'
import { useWorkspace } from '@/hooks/useWorkspace'
import { custom, fakeProjectsApi, finished, mockFetch, TEST_AGENT, TEST_USER, text } from '@tests/helpers/sse'
import { useDataStore } from '@/store/data'
import { useSettingsStore } from '@/store/settings'
import { WorkspaceRoutes } from '@/routes'
import { WorkspaceProvider } from '@/workspace/WorkspaceProvider'

/**
 * Test agents covering every slot:
 *   tutor   – default input; its `display` custom event opens an output-panel item
 *   quiz    – the same, plus its own display renderer
 *   browser – its own panel (wide, with state), settings, and input that depends on config
 */
vi.mock('@/agents', async () => {
  const { defineAgent } = await import('@/core/defineAgent')
  const { outputParser, panelItem } = await import('@/core/customEvents')
  const parse = outputParser(panelItem('display', { kind: 'markdown' }))
  const { Bot, Globe, GraduationCap } = await import('lucide-react')
  const Quiz = ({ item }: DisplayRendererProps<string>) => <p>quiz renderer: {item.data}</p>
  function BrowserPanel({ api }: PanelProps<{ voice: boolean }>) {
    const url = (api.state as string | undefined) ?? 'about:blank'
    return (
      <div>
        <p>browsing {url}</p>
        <p>mode {api.mode}</p>
        <button onClick={() => api.setState('https://example.test')}>go</button>
        <button onClick={() => api.send('summarise this page')}>ask</button>
        <button onClick={() => api.upsertDisplay({ id: 'n', kind: 'markdown', title: 'Note', data: 'x' })}>note</button>
        <button onClick={() => api.removeDisplay('n')}>unnote</button>
        <button onClick={() => api.setMode('full')}>full</button>
        <button onClick={api.close}>close</button>
        <p>displays {api.displays.length}</p>
      </div>
    )
  }
  function Settings({ value, onChange }: ConfigPanelProps<{ voice: boolean }>) {
    return (
      <label>
        <input type="checkbox" checked={value.voice} onChange={(e) => onChange({ voice: e.target.checked })} />
        Voice mode
      </label>
    )
  }
  const agents = [
    defineAgent({ id: 'tutor', name: 'Tutor', icon: GraduationCap, output: { parse } }),
    defineAgent({ id: 'quiz', name: 'Quizzer', icon: Bot, output: { parse, renderers: { quiz: Quiz } } }),
    defineAgent<{ voice: boolean }>({
      id: 'browser',
      name: 'Browser',
      icon: Globe,
      input: { capabilities: (c) => (c.voice ? { audio: {} } : {}) },
      output: { Panel: BrowserPanel, panelMode: 'wide' },
      config: { defaults: { voice: false }, Panel: Settings },
    }),
  ]
  return { AGENTS: agents, findAgent: (id: string) => agents.find((a) => a.id === id) }
})

afterEach(() => vi.unstubAllGlobals())

// One project with a Tutor (a1), a Quizzer (a2), a Browser (a3) and an agent unknown here (a4).
const api = () =>
  fakeProjectsApi({
    agents: [
      TEST_AGENT,
      { ...TEST_AGENT, id: 'a2', agent_key: 'quiz', name: 'Quizzer' },
      { ...TEST_AGENT, id: 'a3', agent_key: 'browser', name: 'Browser' },
      { ...TEST_AGENT, id: 'a4', agent_key: 'retired', name: 'Old' },
    ],
  })

/** The workspace inside a router, as in the app. */
const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <WorkspaceProvider>{children}</WorkspaceProvider>
  </MemoryRouter>
)

async function renderWorkspace(chunks: string[]) {
  const fetch = mockFetch(chunks, undefined, api())
  const hook = renderHook(() => useWorkspace(), { wrapper })
  await waitFor(() => expect(hook.result.current.loading).toBe(false))
  return { ...hook, fetch }
}

/** The whole shell, desktop-sized, with a handle on the workspace. */
async function renderShell(chunks: string[] = []) {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
  const fetch = mockFetch(chunks, undefined, api())
  // As in the app, the cache already belongs to the signed-in user when the workspace mounts.
  useDataStore.getState().setOwner(TEST_USER.id)
  let ws!: ReturnType<typeof useWorkspace>
  function Probe() {
    ws = useWorkspace()
    return <WorkspaceRoutes />
  }
  render(
    <MemoryRouter>
      <AuthProvider>
        <WorkspaceProvider>
          <Probe />
        </WorkspaceProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => expect(ws.loading).toBe(false))
  return { ws: () => ws, fetch, user: userEvent.setup() }
}

describe('WorkspaceProvider', () => {
  it("switching agents resets the chat and runs the new agent", async () => {
    const { result, fetch } = await renderWorkspace([text('hi'), finished()])
    act(() => result.current.openAgent('a1'))

    await act(() => result.current.chat.send('hello'))
    expect(result.current.chat.messages).toHaveLength(2)
    expect(fetch).toHaveBeenLastCalledWith('/api/v1/agents/a1/run', expect.anything())

    act(() => result.current.openAgent('a2'))
    expect(result.current.agent?.name).toBe('Quizzer')
    expect(result.current.chat.messages).toEqual([])

    await act(() => result.current.chat.send('again'))
    expect(fetch).toHaveBeenLastCalledWith('/api/v1/agents/a2/run', expect.anything())
  })

  it('opening the current agent again keeps the chat', async () => {
    const { result } = await renderWorkspace([text('hi'), finished()])
    act(() => result.current.openAgent('a1'))
    await act(() => result.current.chat.send('hello'))
    act(() => result.current.openAgent('a1'))
    expect(result.current.chat.messages).toHaveLength(2)
  })

  it('a new display opens the panel; closeDisplay closes it', async () => {
    const { result } = await renderWorkspace([
      custom('display', { id: 'q', kind: 'quiz', title: 'Q', data: 'x' }),
      finished(),
    ])
    act(() => result.current.openAgent('a1'))
    await act(() => result.current.chat.send('go'))
    expect(result.current.activeDisplay?.id).toBe('q')
    expect(result.current.panelOpen).toBe(true)

    act(() => result.current.closeDisplay())
    expect(result.current.panelOpen).toBe(false)

    act(() => result.current.openDisplay('missing'))
    expect(result.current.activeDisplay).toBeNull()
  })

  it('an agent unknown to this frontend has no profile', async () => {
    const { result } = await renderWorkspace([])
    act(() => result.current.openAgent('a4'))
    expect(result.current.activeAgent?.name).toBe('Old')
    expect(result.current.agent).toBeNull()
    expect(result.current.config).toEqual({})
    act(() => result.current.setPanelState('ignored'))
  })

  it('a second mount uses the cached projects instead of asking again', async () => {
    const { fetch, unmount } = await renderWorkspace([])
    unmount()
    const again = renderHook(() => useWorkspace(), { wrapper })
    expect(again.result.current.loading).toBe(false)
    expect(again.result.current.agents).toHaveLength(4)
    expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/projects'))).toHaveLength(1)
  })

  it("removing an agent, or its project, forgets the agent's settings", async () => {
    const { result } = await renderWorkspace([])
    act(() => result.current.openAgent('a3'))
    act(() => result.current.setConfig({ voice: true }))
    act(() => result.current.openAgent('a2'))
    act(() => result.current.setConfig({ level: 2 }))

    await act(() => result.current.deleteAgent('a3'))
    expect(useSettingsStore.getState().agentConfigs).toEqual({ a2: { level: 2 } })

    await act(() => result.current.deleteProject('p1'))
    expect(useSettingsStore.getState().agentConfigs).toEqual({})
    expect(useDataStore.getState().agents).toEqual([])
  })

  it('remembers a closed sidebar on desktop only', async () => {
    const desktop = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    const { result, unmount } = await renderWorkspace([])
    expect(result.current.sidebarOpen).toBe(true)
    act(() => result.current.toggleSidebar())
    expect(useSettingsStore.getState().app.sidebarCollapsed).toBe(true)
    unmount()

    const again = renderHook(() => useWorkspace(), { wrapper })
    expect(again.result.current.sidebarOpen).toBe(false)
    act(() => again.result.current.toggleSidebar())
    expect(useSettingsStore.getState().app.sidebarCollapsed).toBe(false)

    // On mobile the sidebar is an overlay: toggling it is not a preference.
    desktop.mockReturnValue({ matches: false } as MediaQueryList)
    act(() => again.result.current.toggleSidebar())
    expect(useSettingsStore.getState().app.sidebarCollapsed).toBe(false)
  })

  it('setConfig and setPanelState do nothing without an open agent', async () => {
    const { result } = await renderWorkspace([])
    act(() => result.current.setConfig({ voice: true }))
    act(() => result.current.setPanelState('x'))
    expect(result.current.panelState).toBeUndefined()
    expect(useSettingsStore.getState().agentConfigs).toEqual({})
  })
})

describe('agent slots in the shell', () => {
  it("the default panel uses the agent's own renderer and can widen", async () => {
    const { ws, user } = await renderShell([custom('display', { id: 'q', kind: 'quiz', title: 'Quiz', data: '2+2?' }), finished()])
    act(() => ws().openAgent('a2'))
    await act(() => ws().chat.send('quiz me'))
    expect(screen.getByText('quiz renderer: 2+2?')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Expand panel' }))
    expect(ws().panelMode).toBe('wide')
    await user.click(screen.getByRole('button', { name: 'Shrink panel' }))
    expect(ws().panelMode).toBe('side')
  })

  it('a custom panel gets the panel API: state, send, displays, mode and close', async () => {
    const { ws, user, fetch } = await renderShell([text('Summary'), finished()])
    act(() => ws().openAgent('a3'))

    // A custom panel can be opened before any display exists, in its own default mode.
    await user.click(screen.getByRole('button', { name: 'Open display panel' }))
    expect(screen.getByText('mode wide')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'go' }))
    expect(screen.getByText('browsing https://example.test')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'ask' }))
    expect(await screen.findByText('Summary')).toBeInTheDocument()
    const [url, init] = fetch.mock.lastCall!
    expect(url).toBe('/api/v1/agents/a3/run')
    expect(JSON.parse(String(init?.body))).toMatchObject({
      threadId: 't1',
      messages: [{ role: 'user', content: 'summarise this page' }],
    })

    await user.click(screen.getByRole('button', { name: 'note' }))
    expect(screen.getByText('displays 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'unnote' }))
    expect(screen.getByText('displays 0')).toBeInTheDocument()

    // Full mode hides the chat (kept mounted, so a half-typed message survives).
    const chat = () => screen.getByRole('textbox', { hidden: true }).closest('section')!
    await user.click(screen.getByRole('button', { name: 'full' }))
    expect(chat()).toHaveClass('hidden')
    await user.click(screen.getByRole('button', { name: 'close' }))
    expect(chat()).not.toHaveClass('hidden')

    // Panel state survives switching agents; the mode resets to the agent's default.
    act(() => ws().openAgent('a1'))
    act(() => ws().openAgent('a3'))
    await user.click(screen.getByRole('button', { name: 'Open display panel' }))
    expect(screen.getByText('browsing https://example.test')).toBeInTheDocument()
    expect(screen.getByText('mode wide')).toBeInTheDocument()
  })

  it('settings are saved per agent and can change the input', async () => {
    const { ws, user } = await renderShell()
    act(() => ws().openAgent('a1'))
    expect(screen.queryByRole('button', { name: 'Agent settings' })).not.toBeInTheDocument()

    act(() => ws().openAgent('a3'))
    expect(screen.queryByRole('button', { name: 'Record audio' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Agent settings' }))
    expect(screen.getByText('Browser settings')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Voice mode' }))

    expect(ws().config).toEqual({ voice: true })
    expect(JSON.parse(localStorage.getItem('inour:settings')!).state.agentConfigs).toEqual({ a3: { voice: true } })
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Record audio' })).toBeInTheDocument()
  })
})
