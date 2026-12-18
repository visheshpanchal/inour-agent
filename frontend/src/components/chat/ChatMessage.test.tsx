import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Bot } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import type { DisplayItem } from '@/types/agent'
import { ChatMessage } from './ChatMessage'

const d = (id: string, title: string): DisplayItem => ({ id, kind: 'markdown', title, data: '' })

describe('ChatMessage', () => {
  it('renders user text as plain text, not markdown', () => {
    render(<ChatMessage message={{ id: '1', role: 'user', content: '**not bold**' }} />)
    expect(screen.getByText('**not bold**')).toBeInTheDocument()
  })

  it('renders assistant text as markdown', () => {
    render(<ChatMessage message={{ id: '1', role: 'assistant', content: '**bold**' }} />)
    expect(screen.getByText('bold').tagName).toBe('STRONG')
  })

  it('shows typing dots for an empty assistant message', () => {
    render(<ChatMessage message={{ id: '1', role: 'assistant', content: '' }} streaming />)
    expect(screen.getByLabelText('Tutor is typing')).toBeInTheDocument()
  })

  it('shows a caret while streaming content', () => {
    const { container } = render(
      <ChatMessage message={{ id: '1', role: 'assistant', content: 'Hi' }} streaming />,
    )
    expect(container.querySelector('.caret')).toBeInTheDocument()
    expect(screen.queryByLabelText('Tutor is typing')).not.toBeInTheDocument()
  })

  it('has no caret once streaming finishes', () => {
    const { container } = render(
      <ChatMessage message={{ id: '1', role: 'assistant', content: 'Hi' }} />,
    )
    expect(container.querySelector('.caret')).not.toBeInTheDocument()
  })

  it('renders chips only for its own displays and opens them on click', async () => {
    const onOpenDisplay = vi.fn()
    render(
      <ChatMessage
        message={{ id: '1', role: 'assistant', content: '', displayIds: ['a'] }}
        displays={[d('a', 'Mine'), d('b', 'Other')]}
        onOpenDisplay={onOpenDisplay}
      />,
    )
    // Finished message with only a display: no typing dots.
    expect(screen.queryByLabelText('Tutor is typing')).not.toBeInTheDocument()
    expect(screen.queryByText('Other')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Mine' }))
    expect(onOpenDisplay).toHaveBeenCalledWith('a')
  })

  it('does not crash when a chip is clicked without a handler', async () => {
    render(
      <ChatMessage
        message={{ id: '1', role: 'assistant', content: 'x', displayIds: ['a'] }}
        displays={[d('a', 'Chip')]}
        icon={Bot}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Chip' }))
  })
})
