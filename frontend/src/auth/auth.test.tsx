import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, sseResponse, TEST_USER } from '@/test/sse'
import App from '@/App'

afterEach(() => vi.unstubAllGlobals())

type Route = (init?: RequestInit) => Response | Promise<Response>

/** Stub fetch with per-path handlers; anything unrouted fails the test loudly. */
function mockApi(routes: Record<string, Route>) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const route = routes[url]
    if (!route) throw new Error(`Unexpected fetch: ${url}`)
    return route(init)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const signedOut = () => jsonResponse({ detail: 'Not authenticated' }, 401)
const bodyOf = (fetch: ReturnType<typeof mockApi>, url: string) =>
  JSON.parse(fetch.mock.calls.find(([u]) => u === url)![1]!.body as string)

describe('auth flow', () => {
  it('shows a loader, then the sign-in page when there is no session', async () => {
    mockApi({ '/api/v1/auth/me': signedOut })
    render(<App />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(await screen.findByText('Sign in to Inour')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /message/i })).not.toBeInTheDocument()
  })

  it('shows the sign-in page when the backend is unreachable', async () => {
    mockApi({ '/api/v1/auth/me': () => Promise.reject(new TypeError('Failed to fetch')) })
    render(<App />)
    expect(await screen.findByText('Sign in to Inour')).toBeInTheDocument()
  })

  it('signs in, then logs out', async () => {
    const fetch = mockApi({
      '/api/v1/auth/me': signedOut,
      '/api/v1/auth/login': () => jsonResponse(TEST_USER),
      '/api/v1/auth/logout': () => jsonResponse(null, 204),
    })
    const user = userEvent.setup()
    render(<App />)

    await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('What do you want to learn today?')).toBeInTheDocument()
    expect(bodyOf(fetch, '/api/v1/auth/login')).toEqual({
      email: 'ada@example.com',
      password: 'correct horse',
    })
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/login', expect.objectContaining({ credentials: 'include' }))

    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.getByText('AL')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Sign in to Inour')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/logout', expect.objectContaining({ method: 'POST' }))
  })

  it('shows the server error for a wrong password and lets the user retry', async () => {
    let attempts = 0
    mockApi({
      '/api/v1/auth/me': signedOut,
      '/api/v1/auth/login': () =>
        ++attempts === 1
          ? jsonResponse({ detail: 'Invalid email or password' }, 401)
          : jsonResponse(TEST_USER),
    })
    const user = userEvent.setup()
    render(<App />)

    await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password')

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('What do you want to learn today?')).toBeInTheDocument()
  })

  it('registers a new account', async () => {
    const fetch = mockApi({
      '/api/v1/auth/me': signedOut,
      '/api/v1/auth/register': () => jsonResponse(TEST_USER, 201),
    })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Create one' }))
    expect(screen.getByText('Create your account')).toBeInTheDocument()
    expect(screen.getByText('At least 8 characters')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Name'), 'Ada Lovelace')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.type(screen.getByLabelText('Confirm password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('What do you want to learn today?')).toBeInTheDocument()
    expect(bodyOf(fetch, '/api/v1/auth/register')).toEqual({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'correct horse',
    })
  })

  it('checks that the passwords match before registering', async () => {
    const fetch = mockApi({ '/api/v1/auth/me': signedOut })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Create one' }))
    await user.type(screen.getByLabelText('Name'), 'Ada')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.type(screen.getByLabelText('Confirm password'), 'correct horsf')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match')
    expect(fetch).toHaveBeenCalledTimes(1) // only the session check

    // Switching back to sign-in clears the error.
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows taken-email and validation errors from the server', async () => {
    let call = 0
    mockApi({
      '/api/v1/auth/me': signedOut,
      '/api/v1/auth/register': () =>
        ++call === 1
          ? jsonResponse({ detail: 'An account with this email already exists' }, 409)
          : jsonResponse(
              { detail: [{ loc: ['body', 'password'], msg: 'String should have at least 8 characters' }] },
              422,
            ),
    })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Create one' }))
    await user.type(screen.getByLabelText('Name'), 'Ada')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.type(screen.getByLabelText('Confirm password'), 'correct horse')
    const submit = screen.getByRole('button', { name: 'Create account' })

    await user.click(submit)
    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists')

    await user.click(submit)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Password: String should have at least 8 characters',
    )
  })

  it('returns to the sign-in page when the session expires mid-chat', async () => {
    mockApi({
      '/api/v1/auth/me': () => jsonResponse(TEST_USER),
      '/api/v1/chat': () => sseResponse([], { status: 401 }),
    })
    const user = userEvent.setup()
    render(<App />)

    await user.type(await screen.findByRole('textbox'), 'hi{Enter}')
    expect(await screen.findByText('Sign in to Inour')).toBeInTheDocument()
  })

  it('signs out locally even if the logout request fails', async () => {
    mockApi({
      '/api/v1/auth/me': () => jsonResponse(TEST_USER),
      '/api/v1/auth/logout': () => jsonResponse({ detail: 'boom' }, 500),
    })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Open sidebar' }))
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Sign in to Inour')).toBeInTheDocument()
  })
})
