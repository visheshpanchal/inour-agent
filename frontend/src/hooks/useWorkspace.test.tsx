import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspaceProvider } from '@/workspace/WorkspaceProvider'
import { useWorkspace } from './useWorkspace'

describe('useWorkspace', () => {
  it('throws outside a WorkspaceProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useWorkspace())).toThrow(
      'useWorkspace must be used inside <WorkspaceProvider>',
    )
  })

  it('returns the workspace inside a provider', () => {
    const { result } = renderHook(() => useWorkspace(), { wrapper: WorkspaceProvider })
    expect(result.current.agent.id).toBe('tutor')
    expect(result.current.activeDisplay).toBeNull()
  })
})
