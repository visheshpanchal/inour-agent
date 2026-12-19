import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@tests/helpers/sse'
import { WorkspaceProvider } from '@/workspace/WorkspaceProvider'
import { useWorkspace } from '@/hooks/useWorkspace'

afterEach(() => vi.unstubAllGlobals())

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <WorkspaceProvider>{children}</WorkspaceProvider>
  </MemoryRouter>
)

describe('useWorkspace', () => {
  it('throws outside a WorkspaceProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useWorkspace())).toThrow(
      'useWorkspace must be used inside <WorkspaceProvider>',
    )
  })

  it('returns the workspace inside a provider, with no agent open', async () => {
    mockFetch([])
    const { result } = renderHook(() => useWorkspace(), { wrapper })
    expect(result.current.agent).toBeNull()
    expect(result.current.activeDisplay).toBeNull()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.projects.map((p) => p.name)).toEqual(['Math'])
  })
})
