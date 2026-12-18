import { UNAUTHORIZED_EVENT } from '@/auth/context'
import type { AgentEvent, DisplayItem } from '@/types/agent'
import type { Message } from '@/types/chat'

/** Root of the backend API. Endpoints like `/chat` and `/auth/me` are relative to it. */
export const API_BASE = import.meta.env.VITE_API_BASE || '/api/v1'

type Payload = Pick<Message, 'role' | 'content'>[]

/**
 * POST `{ messages }` to an agent endpoint and yield parsed SSE events.
 * Understood events: `token` {text}, `display` {id, kind, title, data}, `done`.
 */
export async function* streamAgent(
  endpoint: string,
  messages: Payload,
  signal?: AbortSignal,
): AsyncGenerator<AgentEvent> {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ messages }),
    credentials: 'include',
    signal,
  })
  if (res.status === 401) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    throw new Error('Your session has expired. Please sign in again.')
  }
  if (!res.ok || !res.body) throw new Error(`Chat request failed: ${res.status}`)

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) return
    buffer += value.replace(/\r\n/g, '\n')

    let sep: number
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      const raw = buffer.slice(0, sep)
      buffer = buffer.slice(sep + 2)
      let event = 'message'
      let data = ''
      for (const line of raw.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data += line.slice(5).trim()
      }
      if (event === 'done') return
      if (!data) continue
      if (event === 'token') yield { type: 'token', text: (JSON.parse(data) as { text: string }).text }
      else if (event === 'display') yield { type: 'display', item: JSON.parse(data) as DisplayItem }
    }
  }
}

/** POST /api/v1/chat and yield streamed text chunks from the SSE response. */
export async function* streamChat(messages: Payload, signal?: AbortSignal): AsyncGenerator<string> {
  for await (const ev of streamAgent('/chat', messages, signal)) {
    if (ev.type === 'token') yield ev.text
  }
}
