import { act, render, renderHook, screen } from '@testing-library/react'
import { Bot, GraduationCap } from 'lucide-react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DisplayPanel } from '@/components/display/DisplayPanel'
import { useWorkspace } from '@/hooks/useWorkspace'
import { mockFetch, sse } from '@/test/sse'
import { defineAgent, type DisplayRendererProps } from '@/types/agent'
import { WorkspaceProvider } from './WorkspaceProvider'

// Two agents, the second with its own display renderer, to test switching and overrides.
vi.mock('@/agents', () => {
  const Quiz = ({ item }: DisplayRendererProps<string>) => <p>quiz renderer: {item.data}</p>
  const agents = [
    defineAgent({ id: 'tutor', name: 'Tutor', icon: GraduationCap, endpoint: '/api/chat' }),
    defineAgent({
      id: 'quiz',
      name: 'Quizzer',
      icon: Bot,
      endpoint: '/api/quiz',
      displayRenderers: { quiz: Quiz },
    }),
  ]
  return { AGENTS: agents, getAgent: (id: string) => agents.find((a) => a.id === id) ?? agents[0] }
})

afterEach(() => vi.unstubAllGlobals())

describe('WorkspaceProvider', () => {
  it('switching agents resets the chat and uses the new endpoint', async () => {
    const fetch = mockFetch([sse('token', { text: 'hi' }), sse('done', {})])
    const { result } = renderHook(() => useWorkspace(), { wrapper: WorkspaceProvider })

    await act(() => result.current.chat.send('hello'))
    expect(result.current.chat.messages).toHaveLength(2)

    act(() => result.current.selectAgent('quiz'))
    expect(result.current.agent.name).toBe('Quizzer')
    expect(result.current.chat.messages).toEqual([])

    await act(() => result.current.chat.send('again'))
    expect(fetch).toHaveBeenLastCalledWith('/api/quiz', expect.anything())
  })

  it('selecting the current agent does nothing', async () => {
    mockFetch([sse('token', { text: 'hi' }), sse('done', {})])
    const { result } = renderHook(() => useWorkspace(), { wrapper: WorkspaceProvider })
    await act(() => result.current.chat.send('hello'))

    act(() => result.current.selectAgent('tutor'))
    expect(result.current.chat.messages).toHaveLength(2)
  })

  it('a new display opens the panel; closeDisplay closes it', async () => {
    mockFetch([sse('display', { id: 'q', kind: 'quiz', title: 'Q', data: 'x' }), sse('done', {})])
    const { result } = renderHook(() => useWorkspace(), { wrapper: WorkspaceProvider })

    await act(() => result.current.chat.send('go'))
    expect(result.current.activeDisplay?.id).toBe('q')

    act(() => result.current.closeDisplay())
    expect(result.current.activeDisplay).toBeNull()

    act(() => result.current.openDisplay('missing'))
    expect(result.current.activeDisplay).toBeNull()
  })

  it("DisplayPanel uses the agent's own renderer for its kinds", async () => {
    mockFetch([sse('display', { id: 'q', kind: 'quiz', title: 'Quiz', data: '2+2?' }), sse('done', {})])
    let ws!: ReturnType<typeof useWorkspace>
    function Probe() {
      ws = useWorkspace()
      return <DisplayPanel />
    }
    render(
      <WorkspaceProvider>
        <Probe />
      </WorkspaceProvider>,
    )

    act(() => ws.selectAgent('quiz'))
    await act(() => ws.chat.send('quiz me'))
    expect(screen.getByText('quiz renderer: 2+2?')).toBeInTheDocument()
  })
})
