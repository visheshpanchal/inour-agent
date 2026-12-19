/**
 * The route table.
 *
 *   /login, /register     sign-in and sign-up; a signed-in user is sent on to the app
 *   /                     the workspace with no agent open (Home)
 *   /agents/:agentId      the workspace with that user agent's chat open
 *   anything else         redirects to /
 *
 * Every workspace route needs a session: without one the user is sent to /login and brought
 * back to the page they asked for after signing in.
 */
import { LoaderCircle } from 'lucide-react'
import { Navigate, Outlet, Route, Routes, useLocation, type Location } from 'react-router'
import { AuthPage } from '@/components/auth/AuthPage'
import { ChatWindow } from '@/components/chat/ChatWindow'
import { Home } from '@/components/home/Home'
import { AppShell } from '@/components/layout/AppShell'
import { useAuth } from '@/hooks/useAuth'
import { paths } from '@/paths'
import { WorkspaceProvider } from '@/workspace/WorkspaceProvider'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path={paths.login} element={<AuthPage mode="login" />} />
        <Route path={paths.register} element={<AuthPage mode="register" />} />
      </Route>
      <Route path="/*" element={<SignedIn />} />
    </Routes>
  )
}

/** The workspace screens, inside the three-column shell. Needs a WorkspaceProvider above it. */
export function WorkspaceRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="agents/:agentId" element={<ChatWindow />} />
      </Route>
      <Route path="*" element={<Navigate to={paths.home} replace />} />
    </Routes>
  )
}

/** Where sign-in should lead: the page that sent the user to it, or Home. */
export interface AuthRedirectState {
  from?: Location
}

function SignedIn() {
  const { user } = useAuth()
  const location = useLocation()

  if (user === undefined) return <Loading />
  if (user === null) {
    return <Navigate to={paths.login} replace state={{ from: location } satisfies AuthRedirectState} />
  }
  // key: a different user gets a fresh workspace, never the previous user's chat.
  return (
    <WorkspaceProvider key={user.id}>
      <WorkspaceRoutes />
    </WorkspaceProvider>
  )
}

function GuestOnly() {
  const { user } = useAuth()
  const location = useLocation()

  if (user === undefined) return <Loading />
  if (user) {
    const from = (location.state as AuthRedirectState | null)?.from
    return <Navigate to={from ? `${from.pathname}${from.search}${from.hash}` : paths.home} replace />
  }
  return <Outlet />
}

function Loading() {
  return (
    <div className="flex h-dvh items-center justify-center" role="status" aria-label="Loading">
      <LoaderCircle className="size-6 animate-spin text-muted-foreground" />
    </div>
  )
}
