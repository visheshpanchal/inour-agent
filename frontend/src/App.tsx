import { BrowserRouter } from 'react-router'
import { AuthProvider } from '@/auth/AuthProvider'
import { AppRoutes } from '@/routes'

/** The router, then the session, then the screens (see routes.tsx). */
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
