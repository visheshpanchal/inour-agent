import { LoaderCircle } from 'lucide-react'
import { useState, type ComponentProps, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/hooks/useAuth'
import { paths } from '@/paths'

export type AuthMode = 'login' | 'register'

const MIN_PASSWORD_LENGTH = 8

const COPY = {
  login: {
    title: 'Sign in to Inour',
    description: 'Welcome back. Enter your email and password.',
    submit: 'Sign in',
    switchPrompt: "Don't have an account?",
    switchAction: 'Create one',
  },
  register: {
    title: 'Create your account',
    description: 'Start learning with your own agents.',
    submit: 'Create account',
    switchPrompt: 'Already have an account?',
    switchAction: 'Sign in',
  },
} as const

/** Sign-in (/login) and sign-up (/register). On success the router leads on (routes.tsx). */
export function AuthPage({ mode }: { mode: AuthMode }) {
  const { login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const copy = COPY[mode]

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email'))
    const password = String(form.get('password'))

    if (mode === 'register' && password !== form.get('confirm')) {
      setError('Passwords do not match')
      return
    }

    setError(null)
    setPending(true)
    try {
      if (mode === 'login') await login(email, password)
      else await register(String(form.get('name')), email, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setPending(false)
    }
  }

  function switchMode() {
    // Keep the state: it remembers which page to return to after signing in.
    void navigate(mode === 'login' ? paths.register : paths.login, { replace: true, state: location.state })
    setError(null)
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-lg">{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* key: remount on mode switch so fields from the other form don't linger */}
          <form key={mode} onSubmit={onSubmit} className="flex flex-col gap-4">
            {mode === 'register' && (
              <Field label="Name" name="name" autoComplete="name" required maxLength={100} />
            )}
            <Field label="Email" name="email" type="email" autoComplete="email" required />
            <Field
              label="Password"
              name="password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'register' ? MIN_PASSWORD_LENGTH : undefined}
              maxLength={128}
              hint={mode === 'register' ? `At least ${MIN_PASSWORD_LENGTH} characters` : undefined}
            />
            {mode === 'register' && (
              <Field
                label="Confirm password"
                name="confirm"
                type="password"
                autoComplete="new-password"
                required
              />
            )}

            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}

            <Button type="submit" size="lg" disabled={pending}>
              {pending && <LoaderCircle className="animate-spin" />}
              {copy.submit}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            {copy.switchPrompt}{' '}
            <button
              type="button"
              onClick={switchMode}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {copy.switchAction}
            </button>
          </p>
        </CardContent>
      </Card>
    </main>
  )
}

interface FieldProps extends ComponentProps<'input'> {
  label: string
  name: string
  hint?: string
}

function Field({ label, name, hint, ...props }: FieldProps) {
  const id = `auth-${name}`
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}
