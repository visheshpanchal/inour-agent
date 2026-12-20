import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { custom, fakeProjectsApi, finished, jsonResponse, mockFetch, text } from '@tests/helpers/sse'
import App from '@/App'

// The real tutor has no custom events yet: give it a `display` event that opens an
// output-panel item, so these tests can drive the panel.
vi.mock('@/agents', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/agents')>()
  const { outputParser, panelItem } = await import('@/core/customEvents')
  const parse = outputParser(panelItem('display', { kind: 'markdown' }))
  const agents = real.AGENTS.map((a) => ({ ...a, output: { ...a.output, parse } }))
  return { AGENTS: agents, findAgent: (id: string) => agents.find((a) => a.id === id) }
})

// Signed in by default (see mockFetch); tests that stream a reply stub fetch again.
beforeEach(() => {
  mockFetch([])
})
afterEach(() => vi.unstubAllGlobals())

/** Render the app, then open the Tutor agent of the "Math" project from the sidebar. */
async function renderApp() {
  const result = render(<App />)
  const user = userEvent.setup()
  const desktop = window.matchMedia('(min-width: 768px)').matches
  await screen.findByRole('heading', { level: 1, name: 'Inour' })
  if (!desktop) await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
  await user.click(await screen.findByRole('button', { name: 'Tutor' }))
  await screen.findByRole('textbox')
  // Narrow screens: put the sidebar away again, like a user would.
  if (!desktop) await user.click(screen.getByRole('button', { name: 'Close sidebar' }))
  return result
}

const notes = { id: 'n1', kind: 'markdown', title: 'Notes', data: '# Recursion notes' }
const code = { id: 'c1', kind: 'code', title: 'Example', data: 'f(n) = f(n-1)' }
const page = { id: 'h1', kind: 'html', title: 'Demo', data: '<p>demo</p>' }

describe('App (integration)', () => {
  it('starts on the Inour home screen, with no chat input', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Inour' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('shows the empty state once an agent is opened', async () => {
    await renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'Tutor' })).toBeInTheDocument()
    expect(screen.getByText('What do you want to learn today?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /New chat/ })).toBeDisabled()
  })

  it('streams a reply when a suggestion is picked', async () => {
    const fetch = mockFetch([text('Recursion is '), text('self-reference.'), finished()])
    await renderApp()

    await userEvent.click(screen.getByText('Explain recursion like I am 12'))

    expect(await screen.findByText('Recursion is self-reference.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/v1/agents/a1/run', expect.objectContaining({ method: 'POST' }))
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
  })

  it('opens displays in the side panel, switches tabs, closes and reopens it', async () => {
    mockFetch([text('See the panel.'), custom('display', notes), custom('display', code), finished()])
    const user = userEvent.setup()
    await renderApp()

    await user.type(screen.getByRole('textbox'), 'teach me{Enter}')

    // The newest display opens automatically.
    const close = await screen.findByRole('button', { name: 'Close panel' })
    expect(screen.getByText('f(n) = f(n-1)')).toBeInTheDocument()

    // Switch to the other tab in the panel header.
    const panel = close.closest('aside')!
    await user.click(within(panel).getByRole('button', { name: 'Notes' }))
    expect(screen.getByRole('heading', { name: 'Recursion notes' })).toBeInTheDocument()

    await user.click(close)
    expect(screen.queryByRole('button', { name: 'Close panel' })).not.toBeInTheDocument()

    // Reopen from the chat header (shows the latest display)…
    await user.click(screen.getByRole('button', { name: 'Open display panel' }))
    expect(screen.getByText('f(n) = f(n-1)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close panel' }))

    // …or from a chip in the message.
    await user.click(screen.getByRole('button', { name: 'Notes' }))
    expect(screen.getByRole('heading', { name: 'Recursion notes' })).toBeInTheDocument()
  })

  it('renders html displays full-bleed in an iframe', async () => {
    mockFetch([custom('display', page), finished()])
    await renderApp()
    await userEvent.type(screen.getByRole('textbox'), 'show me{Enter}')
    expect(await screen.findByTitle('Demo')).toHaveAttribute('sandbox', 'allow-scripts')
  })

  it('shows an error when the request fails', async () => {
    mockFetch([], { status: 503 })
    await renderApp()
    await userEvent.type(screen.getByRole('textbox'), 'hi{Enter}')
    expect(await screen.findByText('Chat request failed: 503')).toBeInTheDocument()
  })

  it('New chat clears the conversation and the panel', async () => {
    mockFetch([text('Answer'), custom('display', notes), finished()])
    const user = userEvent.setup()
    await renderApp()
    await user.type(screen.getByRole('textbox'), 'hi{Enter}')
    await screen.findByText('Answer')

    await user.click(screen.getByRole('button', { name: /New chat/ }))
    expect(screen.queryByText('Answer')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close panel' })).not.toBeInTheDocument()
    expect(screen.getByText('What do you want to learn today?')).toBeInTheDocument()
  })

  it('toggles the sidebar (closed by default on narrow screens)', async () => {
    const user = userEvent.setup()
    await renderApp()
    expect(screen.queryByRole('button', { name: 'Close sidebar' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
    expect(screen.getByRole('button', { name: 'Close sidebar' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close sidebar' }))
    expect(screen.queryByRole('button', { name: 'Close sidebar' })).not.toBeInTheDocument()
  })

  it('closes the sidebar when the mobile backdrop is clicked', async () => {
    const user = userEvent.setup()
    const { container } = await renderApp()
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
    await user.click(container.querySelector('.bg-black\\/30')!)
    expect(screen.queryByRole('button', { name: 'Close sidebar' })).not.toBeInTheDocument()
  })

  it('opens the sidebar by default on desktop; re-opening the agent keeps the chat', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    mockFetch([text('Reply'), finished()])
    const user = userEvent.setup()
    await renderApp()

    await user.type(screen.getByRole('textbox'), 'hi{Enter}')
    await screen.findByText('Reply')

    const sidebar = screen.getByRole('button', { name: 'Close sidebar' }).closest('aside')!
    await user.click(within(sidebar).getByRole('button', { name: 'Tutor' }))
    expect(screen.getByText('Reply')).toBeInTheDocument()
  })
})

describe('Projects and agents', () => {
  beforeEach(() => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
  })

  it('shows "No projects yet" for a new user', async () => {
    mockFetch([], undefined, fakeProjectsApi({ projects: [], agents: [] }))
    render(<App />)
    expect(await screen.findByText('No projects yet')).toBeInTheDocument()
  })

  it('creates a project, adds an agent from the search dialog and opens it', async () => {
    const fetch = mockFetch([], undefined, fakeProjectsApi({ projects: [], agents: [] }))
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'New project' }))
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), 'Physics{Enter}')
    expect(await screen.findByRole('button', { name: 'Physics' })).toHaveAttribute('aria-expanded', 'true')
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/projects',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ name: 'Physics', description: '' }) }),
    )

    await user.click(screen.getByRole('button', { name: 'Add agent to Physics' }))
    const search = await screen.findByRole('textbox', { name: 'Search agents' })
    await user.type(search, 'zzz')
    expect(screen.getByText('No agents match “zzz”')).toBeInTheDocument()
    await user.clear(search)
    await user.type(search, 'tut')
    await user.click(within(screen.getByRole('list', { name: 'Agents' })).getByRole('button', { name: /Tutor/ }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Tutor' })).toBeInTheDocument()
    const header = screen.getByRole('heading', { level: 1, name: 'Tutor' }).parentElement!
    expect(within(header).getByText('Physics')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/agents',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ project_id: 'p2', agent_key: 'tutor' }) }),
    )
  })

  it('Enter in the search dialog picks the first match', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Add agent to Math' }))
    await user.type(await screen.findByRole('textbox', { name: 'Search agents' }), '{Enter}')
    expect(await screen.findByRole('heading', { level: 1, name: 'Tutor' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Tutor' })).toHaveLength(2)
  })

  it('an empty project name cancels; Escape cancels too', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'New project' }))
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), '{Enter}')
    expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'New project' }))
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), 'x{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument()
  })

  it('removing the open agent returns to the home screen', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Tutor' }))
    expect(await screen.findByRole('textbox')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove Tutor' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Inour' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add agent' })).toBeInTheDocument()
  })

  it('deleting a project removes it and its agents after confirming', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Tutor' }))

    await user.click(screen.getByRole('button', { name: 'Delete Math' }))
    expect(screen.getByRole('button', { name: 'Math' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete Math' }))
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('No projects yet')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Inour' })).toBeInTheDocument()
  })

  it('collapses a project', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Math' }))
    expect(screen.queryByRole('button', { name: 'Tutor' })).not.toBeInTheDocument()
  })

  it('shows API errors in the sidebar', async () => {
    const api = fakeProjectsApi()
    mockFetch([], undefined, (url, init) =>
      init?.method === 'POST' ? jsonResponse({ detail: 'Unknown agent: tutor' }, 422) : api(url, init),
    )
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Add agent to Math' }))
    await user.type(await screen.findByRole('textbox', { name: 'Search agents' }), '{Enter}')
    expect(await screen.findByText('Unknown agent: tutor')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'New project' }))
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), 'Bio{Enter}')
    expect(await screen.findByText('Unknown agent: tutor')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue('Bio') // kept for retry
  })

  it('shows an error when projects fail to load', async () => {
    mockFetch([], undefined, (url) => (url.includes('/auth/') ? undefined : jsonResponse({}, 500)))
    render(<App />)
    expect(await screen.findByText('Request failed: 500')).toBeInTheDocument()
  })
})
