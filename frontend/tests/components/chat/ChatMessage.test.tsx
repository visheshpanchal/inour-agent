import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Bot } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import type { DisplayItem, Message, MessagePartProps } from '@/core/types'
import { ChatMessage } from '@/components/chat/ChatMessage'

const d = (id: string, title: string): DisplayItem => ({ id, kind: 'markdown', title, data: '' })
const msg = (role: Message['role'], parts: Message['parts']): Message => ({ id: '1', role, parts })
const text = (t: string) => ({ type: 'text' as const, text: t })

describe('ChatMessage', () => {
  it('renders user text as plain text, not markdown', () => {
    render(<ChatMessage message={msg('user', [text('**not bold**')])} />)
    expect(screen.getByText('**not bold**')).toBeInTheDocument()
  })

  it('renders assistant text as markdown', () => {
    render(<ChatMessage message={msg('assistant', [text('**bold**')])} />)
    expect(screen.getByText('bold').tagName).toBe('STRONG')
  })

  it('shows typing dots named after the agent while waiting', () => {
    render(<ChatMessage message={msg('assistant', [])} streaming agentName="Coach" />)
    expect(screen.getByLabelText('Coach is typing')).toBeInTheDocument()
  })

  it('shows a caret while streaming text, and none afterwards', () => {
    const { container, rerender } = render(
      <ChatMessage message={msg('assistant', [text('Hi')])} streaming />,
    )
    expect(container.querySelector('.caret')).toBeInTheDocument()
    expect(screen.queryByLabelText('Agent is typing')).not.toBeInTheDocument()
    rerender(<ChatMessage message={msg('assistant', [text('Hi')])} />)
    expect(container.querySelector('.caret')).not.toBeInTheDocument()
  })

  it('renders chips only for linked displays and opens them on click', async () => {
    const onOpenDisplay = vi.fn()
    render(
      <ChatMessage
        message={msg('assistant', [{ type: 'display', id: 'a' }, { type: 'display', id: 'gone' }])}
        displays={[d('a', 'Mine'), d('b', 'Other')]}
        onOpenDisplay={onOpenDisplay}
      />,
    )
    expect(screen.queryByLabelText(/is typing/)).not.toBeInTheDocument()
    expect(screen.queryByText('Other')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Mine' }))
    expect(onOpenDisplay).toHaveBeenCalledWith('a')
  })

  it('does not crash when a chip is clicked without a handler', async () => {
    render(
      <ChatMessage
        message={msg('assistant', [text('x'), { type: 'display', id: 'a' }])}
        displays={[d('a', 'Chip')]}
        icon={Bot}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Chip' }))
  })

  it('shows file and audio attachments', () => {
    render(
      <ChatMessage
        message={msg('user', [
          text('see attached'),
          { type: 'file', name: 'notes.pdf', size: 3, mime: 'application/pdf' },
          { type: 'audio', size: 9, mime: 'audio/webm' },
        ])}
      />,
    )
    expect(screen.getByText('notes.pdf')).toBeInTheDocument()
    expect(screen.getByText('Voice message')).toBeInTheDocument()
  })

  it("draws custom parts with the agent's renderer and skips unknown ones", () => {
    const Score = ({ part }: MessagePartProps) => <p>score {String(part.data)}</p>
    render(
      <ChatMessage
        message={msg('assistant', [
          { type: 'custom', name: 'score', data: 7 },
          { type: 'custom', name: 'unknown', data: 1 },
        ])}
        partRenderers={{ score: Score }}
      />,
    )
    expect(screen.getByText('score 7')).toBeInTheDocument()
  })
})
