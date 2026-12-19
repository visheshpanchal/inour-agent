import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { fakeProjectsApi, jsonResponse, mockFetch, sse, sseResponse, TEST_USER } from '@tests/helpers/sse'

afterEach(() => vi.unstubAllGlobals())

const path = () => window.location.pathname

/** Open the app at `url`, desktop-sized so the sidebar is shown. */
function openAt(url: string) {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
  window.history.pushState(null, '', url)
  render(<App />)
  return userEvent.setup()
}

/** Signed out at first; signing in succeeds. Projects/agents and chat as in mockFetch. */
function signedOutApi() {
  const api = fakeProjectsApi()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/me')) return jsonResponse({ detail: 'Not authenticated' }, 401)
      if (url.endsWith('/auth/login')) return jsonResponse(TEST_USER)
      return api(url, init) ?? sseResponse([])
    }),
  )
}

const chatHeading = () => screen.queryByRole('heading', { level: 1, name: 'Tutor' })

describe('routes', () => {
  it('a link to an agent opens its chat directly', async () => {
    mockFetch([])
    openAt('/agents/a1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Tutor' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Ask your tutor anything…')).toBeInTheDocument()
    expect(path()).toBe('/agents/a1')
  })

  it('opening an agent puts it in the URL; Back returns Home with a fresh chat', async () => {
    mockFetch([sse('token', { text: 'Hello!' }), sse('done', {})])
    const user = openAt('/')
    const sidebar = await screen.findByRole('complementary')
    await user.click(await within(sidebar).findByRole('button', { name: 'Tutor' }))
    expect(path()).toBe('/agents/a1')

    await user.type(screen.getByPlaceholderText('Ask your tutor anything…'), 'hi{Enter}')
    expect(await screen.findByText('Hello!')).toBeInTheDocument()

    act(() => window.history.back())
    await waitFor(() => expect(path()).toBe('/'))
    expect(chatHeading()).not.toBeInTheDocument()

    act(() => window.history.forward())
    await waitFor(() => expect(path()).toBe('/agents/a1'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Tutor' })).toBeInTheDocument()
    expect(screen.queryByText('Hello!')).not.toBeInTheDocument()
  })

  it('a link to an agent the user does not have leads Home', async () => {
    mockFetch([])
    openAt('/agents/nope')
    await waitFor(() => expect(path()).toBe('/'))
    expect(screen.getByRole('heading', { level: 1, name: 'Inour' })).toBeInTheDocument()
  })

  it('an unknown path leads Home', async () => {
    mockFetch([])
    openAt('/no/such/page')
    await waitFor(() => expect(path()).toBe('/'))
  })

  it('signed out, a link leads to sign-in, and signing in returns to it', async () => {
    signedOutApi()
    const user = openAt('/agents/a1')
    expect(await screen.findByText('Sign in to Inour')).toBeInTheDocument()
    expect(path()).toBe('/login')

    // Switching to sign-up and back keeps where to return to.
    await user.click(screen.getByRole('button', { name: 'Create one' }))
    expect(path()).toBe('/register')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(path()).toBe('/login')

    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Tutor' })).toBeInTheDocument()
    expect(path()).toBe('/agents/a1')
  })

  it('/register opens the sign-up form', async () => {
    signedOutApi()
    openAt('/register')
    expect(await screen.findByText('Create your account')).toBeInTheDocument()
  })

  it('signed in, the sign-in page leads Home', async () => {
    mockFetch([])
    openAt('/login')
    await waitFor(() => expect(path()).toBe('/'))
    expect(screen.queryByText('Sign in to Inour')).not.toBeInTheDocument()
  })

  it('adding an agent opens it; removing the open agent leads Home', async () => {
    mockFetch([])
    const user = openAt('/')
    await user.click(await screen.findByRole('button', { name: 'Add agent to Math' }))
    await user.click(within(screen.getByRole('list', { name: 'Agents' })).getByRole('button', { name: /Tutor/ }))
    await waitFor(() => expect(path()).toMatch(/^\/agents\/a\d+$/))
    expect(path()).not.toBe('/agents/a1')

    await user.click(screen.getAllByRole('button', { name: 'Remove Tutor' }).at(-1)!)
    await waitFor(() => expect(path()).toBe('/'))
  })
})
