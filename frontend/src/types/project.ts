export interface Project {
  id: string
  name: string
  description: string
  created_at: string
  updated_at: string
  agent_ids: string[]
}

/** An agent the user added to a project. `agent_key` is the AgentDefinition id, e.g. "tutor". */
export interface UserAgent {
  id: string
  project_id: string
  agent_key: string
  name: string
  /** The agent's conversations (AG-UI threadId), oldest first. One per agent for now. */
  thread_ids: string[]
  created_at: string
  updated_at: string
}
