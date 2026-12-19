import { afterEach, describe, expect, it, vi } from 'vitest'
import { STALE_AFTER_MS, useDataStore } from '@/store/data'
import { fakeProjectsApi, jsonResponse, mockFetch, TEST_AGENT, TEST_PROJECT } from '@tests/helpers/sse'

afterEach(() => vi.unstubAllGlobals())

const store = () => useDataStore.getState()

/** How many times the projects list was requested. */
const projectFetches = (fetch: ReturnType<typeof mockFetch>) =>
  fetch.mock.calls.filter(([url, init]) => String(url).endsWith('/projects') && !init?.method).length

describe('data store: loading', () => {
  it('fetches projects and agents once, then serves them from the cache', async () => {
    const fetch = mockFetch([])
    await store().load()
    expect(store().projects.map((p) => p.name)).toEqual(['Math'])
    expect(store().agents.map((a) => a.id)).toEqual(['a1'])
    expect(store().fetching).toBe(false)

    await store().load()
    expect(projectFetches(fetch)).toBe(1)
  })

  it('concurrent loads share one request', async () => {
    const fetch = mockFetch([])
    await Promise.all([store().load(), store().load(), store().load()])
    expect(projectFetches(fetch)).toBe(1)
  })

  it('fetches again when the cache is stale, or when forced', async () => {
    const fetch = mockFetch([])
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    await store().load()

    now.mockReturnValue(1_000_000 + STALE_AFTER_MS - 1)
    await store().load()
    expect(projectFetches(fetch)).toBe(1)

    now.mockReturnValue(1_000_000 + STALE_AFTER_MS)
    await store().load()
    expect(projectFetches(fetch)).toBe(2)

    await store().load({ force: true })
    expect(projectFetches(fetch)).toBe(3)
  })

  it('keeps the data across a reload, so a fresh cache needs no request', async () => {
    mockFetch([])
    await store().load()
    const saved = JSON.parse(localStorage.getItem('inour:data')!) as { state: Record<string, unknown> }
    // Only the data is stored, not this page's request state.
    expect(Object.keys(saved.state).sort()).toEqual(['agents', 'fetchedAt', 'projects', 'userId'])

    // A new page: empty memory, the same storage (setState writes through, so put it back).
    const stored = localStorage.getItem('inour:data')!
    useDataStore.setState({ projects: [], agents: [], fetchedAt: null })
    localStorage.setItem('inour:data', stored)
    await useDataStore.persist.rehydrate()
    expect(store().projects.map((p) => p.name)).toEqual(['Math'])

    const fetch = mockFetch([])
    await store().load()
    expect(projectFetches(fetch)).toBe(0)
  })

  it('records a failed load without rejecting', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: 'Database is down' }, 500)))
    await expect(store().load()).resolves.toBeUndefined()
    expect(store().error).toBe('Database is down')
    expect(store().fetchedAt).toBeNull()
    expect(store().fetching).toBe(false)
  })
})

describe('data store: owner', () => {
  it('a different user empties the cache; the same user keeps it', async () => {
    mockFetch([])
    store().setOwner('u1')
    await store().load()

    store().setOwner('u1')
    expect(store().projects).toHaveLength(1)

    store().setOwner('u2')
    expect(store()).toMatchObject({ userId: 'u2', projects: [], agents: [], fetchedAt: null })

    store().setOwner(null)
    expect(store().userId).toBeNull()
  })

  it("drops an answer that arrives after the user changed", async () => {
    const answers: (() => void)[] = []
    const api = fakeProjectsApi()
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => new Promise<Response>((resolve) => {
        answers.push(() => resolve(api(url, init)!))
      })),
    )
    store().setOwner('u1')
    const loading = store().load()
    store().setOwner('u2')
    answers.forEach((answer) => answer())
    await loading
    expect(store()).toMatchObject({ userId: 'u2', projects: [], fetchedAt: null })
  })
})

describe('data store: changes', () => {
  it('creating and deleting update the cache without refetching', async () => {
    const fetch = mockFetch([])
    await store().load()

    const project = await store().createProject('Physics')
    expect(store().projects.map((p) => p.name)).toEqual(['Physics', 'Math'])

    const agent = await store().addAgent(project.id, 'tutor')
    expect(store().agents.map((a) => a.id)).toEqual(['a1', agent.id])
    expect(store().projects[0].agent_ids).toEqual([agent.id])

    await store().deleteAgent(agent.id)
    expect(store().agents.map((a) => a.id)).toEqual(['a1'])
    expect(store().projects[0].agent_ids).toEqual([])

    await store().deleteProject(TEST_PROJECT.id)
    expect(store().projects.map((p) => p.name)).toEqual(['Physics'])
    expect(store().agents).toEqual([]) // its agents went with it

    expect(projectFetches(fetch)).toBe(1)
  })

  it('a failed change records the error and rethrows; the next request clears it', async () => {
    const api = fakeProjectsApi({ agents: [TEST_AGENT] })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        init?.method === 'POST' ? jsonResponse({ detail: 'Name taken' }, 409) : api(url, init)!,
      ),
    )
    await expect(store().createProject('Math')).rejects.toThrow('Name taken')
    expect(store().error).toBe('Name taken')

    await store().deleteAgent('a1')
    expect(store().error).toBeNull()
  })

  it('reset empties everything', async () => {
    mockFetch([])
    store().setOwner('u1')
    await store().load()
    store().reset()
    expect(store()).toMatchObject({ userId: null, projects: [], agents: [], fetchedAt: null, error: null })
  })
})
