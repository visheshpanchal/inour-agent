import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InputComponentProps } from '@/core/types'
import { InputBar } from '@/components/input/InputBar'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function setup(props: Partial<InputComponentProps> = {}) {
  const onSend = vi.fn()
  const onStop = vi.fn()
  render(
    <InputBar
      capabilities={{}}
      placeholder="Ask anything…"
      isStreaming={false}
      onSend={onSend}
      onStop={onStop}
      {...props}
    />,
  )
  return { onSend, onStop, box: screen.getByRole('textbox'), user: userEvent.setup() }
}

const file = (name: string, bytes = 10, type = 'application/pdf') =>
  new File([new Uint8Array(bytes)], name, { type })

const pick = (...files: File[]) =>
  fireEvent.change(screen.getByTestId('file-input'), { target: { files } })

describe('InputBar: text', () => {
  it('shows the placeholder', () => {
    setup()
    expect(screen.getByPlaceholderText('Ask anything…')).toBeInTheDocument()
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

  it('sends on Enter as a UserInput and clears the box', async () => {
    const { box, user, onSend } = setup()
    await user.type(box, 'hello{Enter}')
    expect(onSend).toHaveBeenCalledWith({ text: 'hello', files: [], audio: null })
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
    expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ text: 'click me' }))
  })

  it('shows Stop while streaming and does not send', async () => {
    const { box, user, onSend, onStop } = setup({ isStreaming: true })
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument()
    await user.type(box, 'wait{Enter}')
    expect(onSend).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(onStop).toHaveBeenCalledOnce()
  })

  it('shows no attach or microphone button for a text-only agent', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Attach files' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Record audio' })).not.toBeInTheDocument()
  })
})

describe('InputBar: files', () => {
  const caps = { files: { accept: ['application/pdf', 'image/*'], maxFiles: 2, maxSizeMB: 1 } }

  it('offers an attach button with the accepted types', async () => {
    const { user } = setup({ capabilities: caps })
    const input = screen.getByTestId('file-input')
    expect(input).toHaveAttribute('accept', 'application/pdf,image/*')
    expect(input).toHaveAttribute('multiple')
    const click = vi.spyOn(input, 'click')
    await user.click(screen.getByRole('button', { name: 'Attach files' }))
    expect(click).toHaveBeenCalled()
  })

  it('sends attached files, even without text, and clears them', async () => {
    const { user, onSend } = setup({ capabilities: caps })
    const a = file('a.pdf')
    pick(a)
    expect(screen.getByText('a.pdf')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSend).toHaveBeenCalledWith({ text: '', files: [a], audio: null })
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument()
  })

  it('removes an attachment', async () => {
    const { user } = setup({ capabilities: caps })
    pick(file('a.pdf'), file('b.pdf'))
    await user.click(screen.getByRole('button', { name: 'Remove a.pdf' }))
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument()
    expect(screen.getByText('b.pdf')).toBeInTheDocument()
  })

  it('rejects files over the size limit', () => {
    setup({ capabilities: caps })
    pick(file('big.pdf', 2 * 1024 * 1024))
    expect(screen.queryByRole('list', { name: 'Attachments' })).not.toBeInTheDocument()
    expect(screen.getByText('big.pdf: larger than 1 MB')).toBeInTheDocument()
  })

  it('keeps at most maxFiles', () => {
    setup({ capabilities: caps })
    pick(file('a.pdf'), file('b.pdf'), file('c.pdf'))
    expect(screen.getByText('At most 2 files')).toBeInTheDocument()
    expect(screen.queryByText('c.pdf')).not.toBeInTheDocument()
  })

  it('picks a single file when maxFiles is 1', () => {
    setup({ capabilities: { files: { accept: ['*/*'], maxFiles: 1 } } })
    expect(screen.getByTestId('file-input')).not.toHaveAttribute('multiple')
    pick(file('a.pdf'), file('b.pdf'))
    expect(screen.getByText('At most 1 file')).toBeInTheDocument()
  })

  it('accepts any size and count without limits', () => {
    setup({ capabilities: { files: { accept: [] } } })
    pick(file('a.pdf'))
    fireEvent.change(screen.getByTestId('file-input'), { target: { files: null } })
    expect(screen.getByText('a.pdf')).toBeInTheDocument()
  })
})

describe('InputBar: audio', () => {
  /** A fake MediaRecorder + microphone. */
  function fakeMic({ deny = false } = {}) {
    const stopTrack = vi.fn()
    class FakeRecorder {
      state = 'inactive'
      mimeType = 'audio/webm'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      start() {
        this.state = 'recording'
      }
      stop() {
        this.state = 'inactive'
        this.ondataavailable?.({ data: new Blob(['abc']) })
        this.onstop?.()
      }
    }
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: deny
          ? vi.fn().mockRejectedValue(new Error('denied'))
          : vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }),
      },
    })
    return { stopTrack }
  }

  it('records a clip and sends it', async () => {
    const { stopTrack } = fakeMic()
    const { user, onSend } = setup({ capabilities: { audio: {} } })

    await user.click(screen.getByRole('button', { name: 'Record audio' }))
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled() // not while recording
    await user.click(await screen.findByRole('button', { name: 'Stop recording' }))
    expect(stopTrack).toHaveBeenCalled()
    expect(screen.getByText('Voice message')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record audio' })).toBeDisabled() // one clip at a time

    await user.click(screen.getByRole('button', { name: 'Send' }))
    const sent = onSend.mock.calls[0][0]
    expect(sent.audio).toBeInstanceOf(Blob)
    expect(sent.audio.type).toBe('audio/webm')
  })

  it('stops by itself after maxSeconds and shows the elapsed time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    fakeMic()
    const { user } = setup({ capabilities: { audio: { maxSeconds: 2 } } })
    await user.click(screen.getByRole('button', { name: 'Record audio' }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.getByRole('button', { name: 'Stop recording' })).toHaveTextContent('0:01')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.queryByRole('button', { name: 'Stop recording' })).not.toBeInTheDocument()
    expect(screen.getByText('Voice message')).toBeInTheDocument()
  })

  it('removes a recorded clip', async () => {
    fakeMic()
    const { user } = setup({ capabilities: { audio: {} } })
    await user.click(screen.getByRole('button', { name: 'Record audio' }))
    await user.click(await screen.findByRole('button', { name: 'Stop recording' }))
    await user.click(screen.getByRole('button', { name: 'Remove Voice message' }))
    expect(screen.queryByText('Voice message')).not.toBeInTheDocument()
  })

  it('reports a denied microphone', async () => {
    fakeMic({ deny: true })
    const { user } = setup({ capabilities: { audio: {} } })
    await user.click(screen.getByRole('button', { name: 'Record audio' }))
    expect(await screen.findByText('Microphone access was denied')).toBeInTheDocument()
  })

  it('disables recording where the browser cannot record', () => {
    vi.stubGlobal('MediaRecorder', undefined)
    setup({ capabilities: { audio: {} } })
    expect(screen.getByRole('button', { name: 'Record audio' })).toBeDisabled()
  })
})
