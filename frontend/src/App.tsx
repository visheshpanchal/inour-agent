import { LoaderCircle } from 'lucide-react'
import { AuthProvider } from '@/auth/AuthProvider'
import { AuthPage } from '@/components/auth/AuthPage'
import { AppShell } from '@/components/layout/AppShell'
import { useAuth } from '@/hooks/useAuth'
import { WorkspaceProvider } from '@/workspace/WorkspaceProvider'

export default function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  )
}

/** Sign-in first: the workspace only mounts once there is a user. */
function AuthGate() {
  const { user } = useAuth()

  if (user === undefined) {
    return (
      <div className="flex h-dvh items-center justify-center" role="status" aria-label="Loading">
        <LoaderCircle className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (user === null) return <AuthPage />

  // key: a different user gets a fresh workspace, never the previous user's chat.
  return (
    <WorkspaceProvider key={user.id}>
      <AppShell />
    </WorkspaceProvider>
  )
}
