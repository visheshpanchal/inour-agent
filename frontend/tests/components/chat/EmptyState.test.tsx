import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EmptyState } from '@/components/chat/EmptyState'

describe('EmptyState', () => {
  it('shows default title and suggestions', () => {
    render(<EmptyState onPick={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'What do you want to learn today?' })).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(4)
  })

  it('shows a custom title and suggestions', () => {
    render(<EmptyState onPick={vi.fn()} title="Hello" suggestions={['One', 'Two']} />)
    expect(screen.getByRole('heading', { name: 'Hello' })).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['One', 'Two'])
  })

  it('picks a suggestion on click', async () => {
    const onPick = vi.fn()
    render(<EmptyState onPick={onPick} suggestions={['Pick me']} />)
    await userEvent.click(screen.getByRole('button', { name: 'Pick me' }))
    expect(onPick).toHaveBeenCalledWith('Pick me')
  })

  it('picks a suggestion with Enter but not other keys', async () => {
    const onPick = vi.fn()
    const user = userEvent.setup()
    render(<EmptyState onPick={onPick} suggestions={['Keyboard']} />)
    screen.getByRole('button', { name: 'Keyboard' }).focus()
    await user.keyboard('a')
    expect(onPick).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    expect(onPick).toHaveBeenCalledWith('Keyboard')
  })
})
