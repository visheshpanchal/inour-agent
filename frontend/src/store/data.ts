/**
 * Cache of the user's server data (projects and the agents in them).
 *
 * - Fresh data (fetched less than STALE_AFTER_MS ago) is used without asking the server again,
 *   also after a page reload: the cache is kept in localStorage.
 * - Concurrent loads share one request.
 * - Mutations update the cache from the server's answer instead of refetching.
 * - The cache belongs to one user: `setOwner` (called by AuthProvider) empties it when the
 *   signed-in user changes or signs out.
 */
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import * as api from '@/lib/projects'
import type { Project, UserAgent } from '@/types/project'

/** Cached data younger than this is used as is; older data is fetched again. */
export const STALE_AFTER_MS = 5 * 60 * 1000

export interface DataState {
  /** Whose data this is; null when nobody is signed in (or in tests without auth). */
  userId: string | null
  /** Newest first. */
  projects: Project[]
  /** Every agent the user added, across all projects. */
  agents: UserAgent[]
  /** When projects and agents were last fetched (ms since epoch); null = never. */
  fetchedAt: number | null
  /** A fetch is running. */
  fetching: boolean
  /** The last failed request. */
  error: string | null

  /** Fetches projects and agents unless the cache is fresh; `force` always fetches. Never rejects. */
  load: (opts?: { force?: boolean }) => Promise<void>
  createProject: (name: string) => Promise<Project>
  deleteProject: (id: string) => Promise<void>
  addAgent: (projectId: string, agentKey: string) => Promise<UserAgent>
  deleteAgent: (id: string) => Promise<void>
  /** Points the cache at a user; empties it if that is not the current owner. */
  setOwner: (userId: string | null) => void
  /** Empties the cache. */
  reset: () => void
}

type Data = Pick<DataState, 'userId' | 'projects' | 'agents' | 'fetchedAt' | 'fetching' | 'error'>

const EMPTY: Data = { userId: null, projects: [], agents: [], fetchedAt: null, fetching: false, error: null }

const message = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong')

/** The running fetch, shared by concurrent loads. */
let inflight: Promise<void> | null = null

export const useDataStore = create<DataState>()(
  persist(
    (set, get) => {
      /** Runs a request, recording its error; rethrows so callers can react. */
      async function run<T>(fn: () => Promise<T>): Promise<T> {
        set({ error: null })
        try {
          return await fn()
        } catch (err) {
          set({ error: message(err) })
          throw err
        }
      }

      return {
        ...EMPTY,

        load: ({ force = false } = {}) => {
          const { fetchedAt, userId } = get()
          if (!force && fetchedAt !== null && Date.now() - fetchedAt < STALE_AFTER_MS) {
            return Promise.resolve()
          }
          if (inflight) return inflight

          set({ fetching: true, error: null })
          const request: Promise<void> = Promise.all([api.listProjects(), api.listAgents()])
            .then(([projects, agents]) => {
              // Ignore the answer if the user changed while it was on its way.
              if (get().userId === userId) set({ projects, agents, fetchedAt: Date.now() })
            })
            .catch((err: unknown) => {
              if (get().userId === userId) set({ error: message(err) })
            })
            .finally(() => {
              if (inflight !== request) return
              inflight = null
              set({ fetching: false })
            })
          inflight = request
          return request
        },

        createProject: async (name) => {
          const project = await run(() => api.createProject(name))
          set((s) => ({ projects: [project, ...s.projects] }))
          return project
        },

        deleteProject: async (id) => {
          await run(() => api.deleteProject(id))
          set((s) => ({
            projects: s.projects.filter((p) => p.id !== id),
            agents: s.agents.filter((a) => a.project_id !== id),
          }))
        },

        addAgent: async (projectId, agentKey) => {
          const created = await run(() => api.createAgent(projectId, agentKey))
          set((s) => ({
            agents: [...s.agents, created],
            projects: s.projects.map((p) =>
              p.id === projectId ? { ...p, agent_ids: [...p.agent_ids, created.id] } : p,
            ),
          }))
          return created
        },

        deleteAgent: async (id) => {
          await run(() => api.deleteAgent(id))
          set((s) => ({
            agents: s.agents.filter((a) => a.id !== id),
            projects: s.projects.map((p) => ({ ...p, agent_ids: p.agent_ids.filter((x) => x !== id) })),
          }))
        },

        setOwner: (userId) => {
          if (get().userId === userId) return
          inflight = null
          set({ ...EMPTY, userId })
        },

        reset: () => {
          inflight = null
          set(EMPTY)
        },
      }
    },
    {
      name: 'inour:data',
      // Bump with a `migrate` when the shape of the stored data changes.
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Only the data itself; `fetching` and `error` describe this page's requests.
      partialize: ({ userId, projects, agents, fetchedAt }) => ({ userId, projects, agents, fetchedAt }),
    },
  ),
)
