/** Root of the backend API. Endpoints like `/chat` and `/auth/me` are relative to it. */
export const API_BASE = import.meta.env.VITE_API_BASE || '/api/v1'
