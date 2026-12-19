/** The app's URLs. Build links with these instead of writing paths by hand. */
export const paths = {
  home: '/',
  login: '/login',
  register: '/register',
  agent: (userAgentId: string) => `/agents/${encodeURIComponent(userAgentId)}`,
} as const

/** Route pattern of an agent's chat; `agentId` is the user agent's id. */
export const AGENT_ROUTE = '/agents/:agentId'
