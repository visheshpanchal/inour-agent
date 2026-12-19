import { useEffect, useRef } from 'react'
import { isBridgeMessage, withBridge, BRIDGE_CHANNEL, type BridgeMessage } from '@/core/bridge'

interface Props {
  title: string
  /** An HTML document; the bridge client is added to it. */
  html?: string
  /** Or a page by URL; it must speak the bridge protocol itself. */
  src?: string
  /** Sent to the page as 'init' when it is ready, and as 'update' whenever it changes. */
  data?: unknown
  /** Called for every message the page sends (except 'ready'). */
  onAction?: (action: Omit<BridgeMessage, 'channel'>) => void
}

/**
 * Runs any HTML in an iframe without same-origin access: it cannot read the app's cookies,
 * storage or DOM, and can only talk to the app through the bridge.
 */
export function SandboxedApp({ title, html, src, data, onAction }: Props) {
  const frame = useRef<HTMLIFrameElement>(null)
  const ready = useRef(false)
  const latest = useRef({ data, onAction })

  useEffect(() => {
    latest.current = { data, onAction }
    if (ready.current) post('update', data)
  }, [data, onAction])

  useEffect(() => {
    ready.current = false
    const listener = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !isBridgeMessage(e.data)) return
      if (e.data.type === 'ready') {
        ready.current = true
        post('init', latest.current.data)
      } else {
        latest.current.onAction?.({ type: e.data.type, payload: e.data.payload })
      }
    }
    window.addEventListener('message', listener)
    return () => window.removeEventListener('message', listener)
  }, [html, src])

  function post(type: string, payload: unknown) {
    // The sandboxed page has an opaque origin, so '*' is the only target that reaches it.
    frame.current?.contentWindow?.postMessage({ channel: BRIDGE_CHANNEL, type, payload }, '*')
  }

  return (
    <iframe
      ref={frame}
      title={title}
      src={html === undefined ? src : undefined}
      srcDoc={html === undefined ? undefined : withBridge(html)}
      sandbox="allow-scripts allow-forms"
      className="size-full border-0 bg-white"
    />
  )
}
