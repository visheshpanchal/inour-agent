import { Search } from 'lucide-react'
import { useState } from 'react'
import { AGENTS } from '@/agents'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { AnyAgentProfile } from '@/core/types'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called with the picked agent's id (its registry `agent_key`). */
  onPick: (agentKey: string) => void
  projectName?: string
}

const matches = (a: AnyAgentProfile, q: string) =>
  `${a.name} ${a.description}`.toLowerCase().includes(q.trim().toLowerCase())

/** Search the available agents and pick one to add to a project. */
export function AgentPicker({ open, onOpenChange, onPick, projectName }: Props) {
  const [query, setQuery] = useState('')
  const results = AGENTS.filter((a) => matches(a, query))

  const pick = (key: string) => {
    onPick(key)
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setQuery('')
        onOpenChange(o)
      }}
    >
      <DialogContent className="p-0">
        <div className="border-b px-4 pt-3 pb-2">
          <DialogTitle>Add an agent{projectName ? ` to ${projectName}` : ''}</DialogTitle>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && results[0] && pick(results[0].id)}
              placeholder="Search agents…"
              aria-label="Search agents"
              className="pl-8"
            />
          </div>
        </div>
        <ul className="max-h-80 overflow-y-auto p-2" aria-label="Agents">
          {results.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => pick(a.id)}
                className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <a.icon className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{a.name}</span>
                  {a.description && (
                    <span className="block truncate text-xs text-muted-foreground">{a.description}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">No agents match “{query}”</li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
