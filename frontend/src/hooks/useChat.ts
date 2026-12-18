import { useCallback, useEffect, useRef, useState } from 'react'
import { streamAgent } from '@/lib/api'
import type { DisplayItem } from '@/types/agent'
import type { Message } from '@/types/chat'

interface Options {
  /** Agent SSE endpoint. Defaults to the original tutor endpoint. */
  endpoint?: string
  /** Called whenever the agent sends a display item (new or updated). */
  onDisplay?: (item: DisplayItem) => void
}

export function useChat({ endpoint = '/chat', onDisplay }: Options = {}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [displays, setDisplays] = useState<DisplayItem[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const onDisplayRef = useRef(onDisplay)
  useEffect(() => {
    onDisplayRef.current = onDisplay
  }, [onDisplay])

  const send = useCallback(
    async (text: string) => {
      const content = text.trim()
      if (!content || isStreaming) return
        /* Send user context to backend */
      const userMsg: Message = { id: crypto.randomUUID(), role: 'user', content }
      const assistantId = crypto.randomUUID()
      const history = [...messages, userMsg]
      setMessages([...history, { id: assistantId, role: 'assistant', content: '' }])
      setError(null)
      setIsStreaming(true)

      const update = (fn: (m: Message) => Message) =>
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? fn(m) : m)))

      const controller = new AbortController()
      abortRef.current = controller
      try {
        const payload = history.map(({ role, content }) => ({ role, content }))
        for await (const ev of streamAgent(endpoint, payload, controller.signal)) {
          if (ev.type === 'token') {
            update((m) => ({ ...m, content: m.content + ev.text }))
          } else {
            const { item } = ev
            setDisplays((prev) =>
              prev.some((d) => d.id === item.id)
                ? prev.map((d) => (d.id === item.id ? item : d))
                : [...prev, item],
            )
            update((m) =>
              m.displayIds?.includes(item.id)
                ? m
                : { ...m, displayIds: [...(m.displayIds ?? []), item.id] },
            )
            onDisplayRef.current?.(item)
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Something went wrong')
          setMessages((prev) =>
            prev.filter((m) => m.id !== assistantId || m.content || m.displayIds?.length),
          )
        }
      } finally {
        setIsStreaming(false)
        abortRef.current = null
      }
    },
    [messages, isStreaming, endpoint],
  )

  const stop = useCallback(() => abortRef.current?.abort(), [])
  const reset = useCallback(() => {
    abortRef.current?.abort()
    setMessages([])
    setDisplays([])
    setError(null)
  }, [])

  return { messages, displays, isStreaming, error, send, stop, reset }
}
