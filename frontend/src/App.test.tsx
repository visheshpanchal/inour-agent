import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, sse } from '@/test/sse'
import App from './App'

// Signed in by default (see mockFetch); tests that stream a reply stub fetch again.
beforeEach(() => {
  mockFetch([])
})
afterEach(() => vi.unstubAllGlobals())

/** Render the app and wait for the session check to let the workspace in. */
async function renderApp() {
  const result = render(<App />)
  await screen.findByRole('textbox')
  return result
}

const notes = { id: 'n1', kind: 'markdown', title: 'Notes', data: '# Recursion notes' }
const code = { id: 'c1', kind: 'code', title: 'Example', data: 'f(n) = f(n-1)' }
const page = { id: 'h1', kind: 'html', title: 'Demo', data: '<p>demo</p>' }

describe('App (integration)', () => {
  it('shows the empty state for the default agent', async () => {
    await renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'Tutor' })).toBeInTheDocument()
    expect(screen.getByText('What do you want to learn today?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /New chat/ })).toBeDisabled()
  })

  it('streams a reply when a suggestion is picked', async () => {
    const fetch = mockFetch([sse('token', { text: 'Recursion is ' }), sse('token', { text: 'self-reference.' }), sse('done', {})])
    await renderApp()

    await userEvent.click(screen.getByText('Explain recursion like I am 12'))

    expect(await screen.findByText('Recursion is self-reference.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/v1/chat', expect.objectContaining({ method: 'POST' }))
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
  })

  it('opens displays in the side panel, switches tabs, closes and reopens it', async () => {
    mockFetch([sse('token', { text: 'See the panel.' }), sse('display', notes), sse('display', code), sse('done', {})])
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
    mockFetch([sse('display', page), sse('done', {})])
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
    mockFetch([sse('token', { text: 'Answer' }), sse('display', notes), sse('done', {})])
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
    expect(screen.queryByText('Inour')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
    expect(screen.getByText('Inour')).toBeInTheDocument()
    expect(screen.getByText('No projects yet')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close sidebar' }))
    expect(screen.queryByText('Inour')).not.toBeInTheDocument()
  })

  it('closes the sidebar when the mobile backdrop is clicked', async () => {
    const user = userEvent.setup()
    const { container } = await renderApp()
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
    await user.click(container.querySelector('.bg-black\\/30')!)
    expect(screen.queryByText('Inour')).not.toBeInTheDocument()
  })

  it('opens the sidebar by default on desktop and starts a new chat from it', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    mockFetch([sse('token', { text: 'Reply' }), sse('done', {})])
    const user = userEvent.setup()
    await renderApp()
    expect(screen.getByText('Inour')).toBeInTheDocument()

    await user.type(screen.getByRole('textbox'), 'hi{Enter}')
    await screen.findByText('Reply')

    const sidebar = screen.getByText('Inour').closest('aside')!
    // Re-selecting the current agent keeps the conversation.
    await user.click(within(sidebar).getByRole('button', { name: 'Tutor' }))
    expect(screen.getByText('Reply')).toBeInTheDocument()

    await user.click(within(sidebar).getByRole('button', { name: 'New chat' }))
    expect(screen.queryByText('Reply')).not.toBeInTheDocument()
  })
})
