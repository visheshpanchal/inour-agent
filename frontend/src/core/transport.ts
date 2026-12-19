/**
 * The only module that knows the wire format. It sends a request body to an agent endpoint
 * and yields normalised AgentEvents. Supporting a new streaming format means changing this file.
 */
import { UNAUTHORIZED_EVENT } from '@/auth/context'
import { API_BASE } from '@/lib/api'
import type { AgentEvent, DisplayItem } from './types'

export async function* streamAgent(
  endpoint: string,
  body: unknown,
  signal?: AbortSignal,
): AsyncGenerator<AgentEvent> {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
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
      let name = 'message'
      let data = ''
      for (const line of raw.split('\n')) {
        if (line.startsWith('event:')) name = line.slice(6).trim()
        else if (line.startsWith('data:')) data += line.slice(5).trim()
      }
      if (name === 'done') return
      if (!data) continue
      yield toEvent(name, JSON.parse(data))
    }
  }
}

function toEvent(name: string, data: unknown): AgentEvent {
  if (name === 'token') return { type: 'text', text: (data as { text: string }).text }
  if (name === 'display') return { type: 'display', item: data as DisplayItem }
  return { type: 'custom', name, data }
}
