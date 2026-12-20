import { vi } from 'vitest'

/** One AG-UI event as an SSE frame, the way the backend sends it (`data: {json}`, no `event:`). */
export const frame = (event: Record<string, unknown>) => `data: ${JSON.stringify(event)}\r\n\r\n`

/** A chunk of chat text (TEXT_MESSAGE_CONTENT). */
export const text = (delta: string, messageId = 'm1') =>
  frame({ type: 'TEXT_MESSAGE_CONTENT', messageId, delta })

/** One of the agent's own events (CUSTOM). */
export const custom = (name: string, value: unknown) => frame({ type: 'CUSTOM', name, value })

/** The end of a successful run (RUN_FINISHED). */
export const finished = () => frame({ type: 'RUN_FINISHED', threadId: 't1', runId: 'r1' })

/** The end of a failed run (RUN_ERROR). */
export const runError = (message: string, code?: string) => frame({ type: 'RUN_ERROR', message, code })

/** A streaming Response whose body yields `chunks` one read at a time. */
export function sseResponse(chunks: string[], init: ResponseInit = {}) {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c))
      controller.close()
    },
  })
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    ...init,
  })
}

export const TEST_USER = {
  id: 'u1',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  created_at: '2026-01-01T00:00:00Z',
}

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

export const TEST_PROJECT = {
  id: 'p1',
  name: 'Math',
  description: '',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  agent_ids: ['a1'],
}

export const TEST_AGENT = {
  id: 'a1',
  project_id: 'p1',
  agent_key: 'tutor',
  name: 'Tutor',
  thread_ids: ['t1'],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

type Row = Record<string, unknown> & { id: string }

/**
 * A tiny in-memory stand-in for the projects/agents API. Answers GET/POST/DELETE on
 * /api/v1/projects and /api/v1/agents; returns undefined for any other URL (including
 * /api/v1/agents/{id}/run, which the caller answers with the stream).
 */
export function fakeProjectsApi(seed: { projects?: Row[]; agents?: Row[] } = {}) {
  const projects: Row[] = structuredClone(seed.projects ?? [TEST_PROJECT])
  const agents: Row[] = structuredClone(seed.agents ?? [TEST_AGENT])
  let next = 1

  return (url: string, init?: RequestInit): Response | undefined => {
    const m = url.match(/\/api\/v1\/(projects|agents)(?:\/([^/?]+))?(?:\?.*)?$/)
    if (!m) return undefined
    const [, kind, id] = m
    const rows = kind === 'projects' ? projects : agents
    const method = init?.method ?? 'GET'

    if (method === 'GET') return jsonResponse(rows)
    if (method === 'DELETE') {
      rows.splice(rows.findIndex((r) => r.id === id), 1)
      return jsonResponse(null, 204)
    }
    const body = JSON.parse(String(init?.body)) as Record<string, string>
    const stamp = { created_at: '2026-01-02T00:00:00Z', updated_at: '2026-01-02T00:00:00Z' }
    const row: Row =
      kind === 'projects'
        ? { id: `p${++next}`, ...body, ...stamp, agent_ids: [] }
        : {
            id: `a${++next}`,
            project_id: body.project_id,
            agent_key: body.agent_key,
            name: 'Tutor',
            thread_ids: [`t${next}`],
            ...stamp,
          }
    rows.push(row)
    return jsonResponse(row, 201)
  }
}

/**
 * Stub global fetch to answer with the given SSE chunks.
 * The session check (GET /api/v1/auth/me) answers with TEST_USER, so the app starts signed in,
 * and /projects + /agents answer with one project ("Math") holding one Tutor agent.
 */
export function mockFetch(chunks: string[], init?: ResponseInit, api = fakeProjectsApi()) {
  const fn = vi.fn(async (url: string, reqInit?: RequestInit) => {
    if (url.endsWith('/api/v1/auth/me')) return jsonResponse(TEST_USER)
    return api(url, reqInit) ?? sseResponse(chunks, init)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}
