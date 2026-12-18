import { AppShell } from '@/components/layout/AppShell'
import { WorkspaceProvider } from '@/workspace/WorkspaceProvider'

export default function App() {
  return (
    <WorkspaceProvider>
      <AppShell />
    </WorkspaceProvider>
  )
}
