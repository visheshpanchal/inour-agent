import { useContext } from 'react'
import { WorkspaceContext } from '@/workspace/context'

export function useWorkspace() {
  const ws = useContext(WorkspaceContext)
  if (!ws) throw new Error('useWorkspace must be used inside <WorkspaceProvider>')
  return ws
}
