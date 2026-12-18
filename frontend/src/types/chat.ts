export type Role = 'user' | 'assistant'

export interface Message {
  id: string
  role: Role
  content: string
  /** Display items this message produced; shown as chips that open the right panel. */
  displayIds?: string[]
}
