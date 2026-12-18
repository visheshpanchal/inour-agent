import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ChatInput } from './ChatInput'

function setup(props: Partial<Parameters<typeof ChatInput>[0]> = {}) {
  const onSend = vi.fn()
  const onStop = vi.fn()
  render(<ChatInput onSend={onSend} onStop={onStop} isStreaming={false} {...props} />)
  return { onSend, onStop, box: screen.getByRole('textbox'), user: userEvent.setup() }
}

describe('ChatInput', () => {
  it('uses the default placeholder, or a custom one', () => {
    const { box } = setup()
    expect(box).toHaveAttribute('placeholder', 'Ask your tutor anything…')
  })

  it('shows a custom placeholder', () => {
    setup({ placeholder: 'Say something' })
    expect(screen.getByPlaceholderText('Say something')).toBeInTheDocument()
  })

  it('disables Send until there is non-blank text', async () => {
    const { box, user } = setup()
    const send = screen.getByRole('button', { name: 'Send' })
    expect(send).toBeDisabled()
    await user.type(box, '   ')
    expect(send).toBeDisabled()
    await user.type(box, 'x')
    expect(send).toBeEnabled()
  })

  it('sends on Enter and clears the box', async () => {
    const { box, user, onSend } = setup()
    await user.type(box, 'hello{Enter}')
    expect(onSend).toHaveBeenCalledWith('hello')
    expect(box).toHaveValue('')
  })

  it('inserts a newline on Shift+Enter instead of sending', async () => {
    const { box, user, onSend } = setup()
    await user.type(box, 'a{Shift>}{Enter}{/Shift}b')
    expect(onSend).not.toHaveBeenCalled()
    expect(box).toHaveValue('a\nb')
  })

  it('sends when the Send button is clicked', async () => {
    const { box, user, onSend } = setup()
    await user.type(box, 'click me')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSend).toHaveBeenCalledWith('click me')
  })

  it('does not send blank text on Enter', async () => {
    const { box, user, onSend } = setup()
    await user.type(box, '  {Enter}')
    expect(onSend).not.toHaveBeenCalled()
  })

  it('shows Stop while streaming and does not send', async () => {
    const { box, user, onSend, onStop } = setup({ isStreaming: true })
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument()

    await user.type(box, 'wait{Enter}')
    expect(onSend).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(onStop).toHaveBeenCalledOnce()
  })
})
