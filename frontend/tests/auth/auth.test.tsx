import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, sseResponse, TEST_AGENT, TEST_PROJECT, TEST_USER } from '@tests/helpers/sse'
import App from '@/App'
import { useDataStore } from '@/store/data'

afterEach(() => vi.unstubAllGlobals())

type Route = (init?: RequestInit) => Response | Promise<Response>

/** The workspace's first requests; a signed-in user with no projects by default. */
const EMPTY_WORKSPACE: Record<string, Route> = {
  '/api/v1/projects': () => jsonResponse([]),
  '/api/v1/agents': () => jsonResponse([]),
}

/** Stub fetch with per-path handlers; anything unrouted fails the test loudly. */
function mockApi(routes: Record<string, Route>) {
  const all = { ...EMPTY_WORKSPACE, ...routes }
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const route = all[url]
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

    expect(await screen.findByRole('heading', { level: 1, name: 'Inour' })).toBeInTheDocument()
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
    expect(await screen.findByRole('heading', { level: 1, name: 'Inour' })).toBeInTheDocument()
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

    expect(await screen.findByRole('heading', { level: 1, name: 'Inour' })).toBeInTheDocument()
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
      '/api/v1/projects': () => jsonResponse([TEST_PROJECT]),
      '/api/v1/agents': () => jsonResponse([TEST_AGENT]),
      '/api/v1/agents/a1/run': () => sseResponse([], { status: 401 }),
    })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Open sidebar' }))
    await user.click(await screen.findByRole('button', { name: 'Tutor' }))
    await user.type(await screen.findByRole('textbox'), 'hi{Enter}')
    expect(await screen.findByText('Sign in to Inour')).toBeInTheDocument()
  })

  it('returns to the sign-in page when loading projects gets a 401', async () => {
    mockApi({
      '/api/v1/auth/me': () => jsonResponse(TEST_USER),
      '/api/v1/projects': signedOut,
    })
    render(<App />)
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

  it('reuses a fresh cache for the same user, and empties it for another user or on log out', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList) // sidebar open
    const cached = { userId: TEST_USER.id, projects: [TEST_PROJECT], agents: [TEST_AGENT], fetchedAt: Date.now() }
    useDataStore.setState(cached)
    const fetch = mockApi({
      '/api/v1/auth/me': () => jsonResponse(TEST_USER),
      '/api/v1/auth/logout': () => jsonResponse(null, 204),
    })
    const user = userEvent.setup()
    const { unmount } = render(<App />)

    // Same user, fresh cache: the sidebar fills without asking for projects.
    expect(await screen.findByText('Math')).toBeInTheDocument()
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/v1/auth/me'])

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Sign in to Inour')).toBeInTheDocument()
    expect(useDataStore.getState()).toMatchObject({ userId: null, projects: [] })
    unmount()

    // Someone else's cache is never shown.
    useDataStore.setState({ ...cached, userId: 'someone-else' })
    render(<App />)
    expect(await screen.findByText('No projects yet')).toBeInTheDocument()
    expect(screen.queryByText('Math')).not.toBeInTheDocument()
  })
})
