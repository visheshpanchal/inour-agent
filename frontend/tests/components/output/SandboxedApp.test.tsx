import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BRIDGE_CLIENT, isBridgeMessage, withBridge } from '@/core/bridge'
import { SandboxedApp } from '@/components/output/SandboxedApp'

/** Simulates the page inside the iframe posting a message to the app. */
function fromPage(frame: HTMLIFrameElement, data: unknown, source: unknown = frame.contentWindow) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, source: source as Window }))
  })
}

describe('bridge', () => {
  it('adds the client right after <head>, or first when there is none', () => {
    expect(withBridge('<html><head><title>x</title></head></html>')).toBe(
      `<html><head>${BRIDGE_CLIENT}<title>x</title></head></html>`,
    )
    expect(withBridge('<p>hi</p>')).toBe(`${BRIDGE_CLIENT}<p>hi</p>`)
  })

  it('recognises only messages on its channel', () => {
    expect(isBridgeMessage({ channel: 'inour', type: 'send' })).toBe(true)
    expect(isBridgeMessage({ channel: 'other', type: 'send' })).toBe(false)
    expect(isBridgeMessage({ channel: 'inour' })).toBe(false)
    expect(isBridgeMessage(null)).toBe(false)
    expect(isBridgeMessage('x')).toBe(false)
  })
})

describe('SandboxedApp', () => {
  it('sandboxes the page without same-origin access', () => {
    render(<SandboxedApp title="App" html="<p>hi</p>" />)
    const frame = screen.getByTitle('App')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-forms')
    expect(frame.getAttribute('srcdoc')).toBe(withBridge('<p>hi</p>'))
  })

  it('sends data on ready and on change, and passes page actions on', () => {
    const onAction = vi.fn()
    const { rerender } = render(<SandboxedApp title="App" html="<p/>" data={{ n: 1 }} onAction={onAction} />)
    const frame = screen.getByTitle('App') as HTMLIFrameElement
    const post = vi.spyOn(frame.contentWindow!, 'postMessage')

    rerender(<SandboxedApp title="App" html="<p/>" data={{ n: 0 }} onAction={onAction} />)
    expect(post).not.toHaveBeenCalled() // not ready yet

    fromPage(frame, { channel: 'inour', type: 'ready' })
    expect(post).toHaveBeenLastCalledWith({ channel: 'inour', type: 'init', payload: { n: 0 } }, '*')

    rerender(<SandboxedApp title="App" html="<p/>" data={{ n: 2 }} onAction={onAction} />)
    expect(post).toHaveBeenLastCalledWith({ channel: 'inour', type: 'update', payload: { n: 2 } }, '*')

    fromPage(frame, { channel: 'inour', type: 'send', payload: { text: 'hi' } })
    expect(onAction).toHaveBeenCalledWith({ type: 'send', payload: { text: 'hi' } })
  })

  it('ignores messages from other windows or channels', () => {
    const onAction = vi.fn()
    render(<SandboxedApp title="App" src="https://app.test/" onAction={onAction} />)
    const frame = screen.getByTitle('App') as HTMLIFrameElement
    expect(frame).toHaveAttribute('src', 'https://app.test/')

    fromPage(frame, { channel: 'inour', type: 'send' }, window)
    fromPage(frame, { channel: 'other', type: 'send' })
    expect(onAction).not.toHaveBeenCalled()
  })
})
