import { request } from '@/lib/http'
import type { Project, UserAgent } from '@/types/project'

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) })

export const listProjects = () => request<Project[]>('/projects')

export const createProject = (name: string, description = '') =>
  request<Project>('/projects', json('POST', { name, description }))

export const deleteProject = (id: string) => request<void>(`/projects/${id}`, { method: 'DELETE' })

export const listAgents = () => request<UserAgent[]>('/agents')

/** `agentKey` is the registry identifier the backend maps to its agent_registry row. */
export const createAgent = (projectId: string, agentKey: string) =>
  request<UserAgent>('/agents', json('POST', { project_id: projectId, agent_key: agentKey }))

export const deleteAgent = (id: string) => request<void>(`/agents/${id}`, { method: 'DELETE' })
