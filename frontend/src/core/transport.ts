/**
 * The only module that knows the wire format: AG-UI over SSE (docs/ag-ui-protocol.md).
 * It runs one turn of a user agent and yields its AG-UI events. Supporting another streaming
 * format means changing this file.
 */
import { EventType, type RunAgentInput } from '@ag-ui/core'
import { UNAUTHORIZED_EVENT } from '@/auth/context'
import { API_BASE } from '@/lib/api'
import type { AgentEvent } from './types'

/** The run ended with RUN_ERROR; `message` is safe to show to the user. */
export class RunError extends Error {
  readonly code: string | undefined

  constructor(message: string, code?: string) {
    super(message)
    this.name = 'RunError'
    this.code = code
  }
}

export const runPath = (agentId: string) => `/agents/${encodeURIComponent(agentId)}/run`

/**
 * POSTs one run of `agentId` and yields its events. RUN_FINISHED ends the stream; RUN_ERROR,
 * an error response or a stream cut before either throws.
 */
export async function* streamRun(
  agentId: string,
  body: RunAgentInput,
  signal?: AbortSignal,
): AsyncGenerator<AgentEvent> {
  const res = await fetch(`${API_BASE}${runPath(agentId)}`, {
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
  if (!res.ok || !res.body) throw new Error(await failureMessage(res))

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) throw new Error('The connection to the agent was interrupted.')
    buffer += value.replace(/\r\n/g, '\n')

    let sep: number
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0, sep)
      buffer = buffer.slice(sep + 2)
      const event = parseFrame(frame)
      if (!event) continue
      if (event.type === EventType.RUN_FINISHED) return
      if (event.type === EventType.RUN_ERROR) throw new RunError(event.message, event.code)
      yield event
    }
  }
}

/** One SSE frame → its AG-UI event. Comments, keep-alives and frames without data give null. */
function parseFrame(frame: string): AgentEvent | null {
  let data = ''
  for (const line of frame.split('\n')) {
    if (line.startsWith('data:')) data += line.slice(5).trimStart()
  }
  if (!data) return null
  const event = JSON.parse(data) as AgentEvent | null
  return typeof event?.type === 'string' ? event : null
}

/** The API's `detail` for a failed request (e.g. "Thread not found"), or the status. */
async function failureMessage(res: Response): Promise<string> {
  try {
    const { detail } = (await res.json()) as { detail?: unknown }
    if (typeof detail === 'string') return detail
  } catch {
    // Not JSON: fall through to the status.
  }
  return `Chat request failed: ${res.status}`
}
