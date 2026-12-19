import { Bot, FileText, Mic, PanelRight, User, type LucideIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import Markdown from 'react-markdown'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import type { DisplayItem, Message, MessagePart, MessagePartProps } from '@/core/types'
import { cn } from '@/lib/utils'

interface Props {
  message: Message
  streaming?: boolean
  /** Assistant avatar icon and name; each agent passes its own. */
  icon?: LucideIcon
  agentName?: string
  /** All display items in the conversation, used to label display chips. */
  displays?: DisplayItem[]
  onOpenDisplay?: (id: string) => void
  /** The agent's renderers for custom parts, by part name. */
  partRenderers?: Record<string, ComponentType<MessagePartProps>>
}

export function ChatMessage({
  message,
  streaming,
  icon: AgentIcon = Bot,
  agentName = 'Agent',
  displays = [],
  onOpenDisplay,
  partRenderers = {},
}: Props) {
  const isUser = message.role === 'user'
  const { parts } = message
  const chips = parts.filter((p) => p.type === 'display' || p.type === 'file' || p.type === 'audio')
  const body = parts.filter((p) => p.type === 'text' || p.type === 'custom')
  const lastIsText = parts.at(-1)?.type === 'text'

  return (
    <div className={cn('flex gap-3', isUser && 'flex-row-reverse')}>
      <Avatar className="mt-0.5 shrink-0">
        <AvatarFallback className={cn(isUser ? 'bg-muted' : 'bg-primary text-primary-foreground')}>
          {isUser ? <User className="size-4" /> : <AgentIcon className="size-4" />}
        </AvatarFallback>
      </Avatar>
      <div
        className={cn(
          'max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed',
          isUser ? 'bg-primary text-primary-foreground' : 'bg-muted',
        )}
      >
        {body.map((part, i) => (
          <Part key={i} part={part} isUser={isUser} renderers={partRenderers} />
        ))}
        {!isUser && streaming && !parts.length && <TypingDots label={`${agentName} is typing`} />}
        {streaming && lastIsText && <span className="caret" aria-hidden />}
        {chips.length > 0 && (
          <div className={cn('flex flex-wrap gap-1.5', body.length > 0 && 'mt-2')}>
            {chips.map((part, i) => (
              <Chip key={i} part={part} displays={displays} onOpenDisplay={onOpenDisplay} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function Part({
  part,
  isUser,
  renderers,
}: {
  part: MessagePart
  isUser: boolean
  renderers: Record<string, ComponentType<MessagePartProps>>
}) {
  if (part.type === 'text') {
    return isUser ? (
      <p className="whitespace-pre-wrap">{part.text}</p>
    ) : (
      <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1.5">
        <Markdown>{part.text}</Markdown>
      </div>
    )
  }
  if (part.type === 'custom') {
    const Renderer = renderers[part.name]
    return Renderer ? <Renderer part={part} /> : null
  }
  return null
}

function Chip({
  part,
  displays,
  onOpenDisplay,
}: {
  part: MessagePart
  displays: DisplayItem[]
  onOpenDisplay?: (id: string) => void
}) {
  if (part.type === 'display') {
    const item = displays.find((d) => d.id === part.id)
    if (!item) return null
    return (
      <button
        type="button"
        onClick={() => onOpenDisplay?.(item.id)}
        className="flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
      >
        <PanelRight className="size-3.5" /> {item.title}
      </button>
    )
  }
  if (part.type === 'file') return <Attachment icon={<FileText />} label={part.name} />
  if (part.type === 'audio') return <Attachment icon={<Mic />} label="Voice message" />
  return null
}

function Attachment({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="flex max-w-56 items-center gap-1.5 rounded-lg border border-current/20 px-2 py-1 text-xs [&_svg]:size-3.5 [&_svg]:shrink-0">
      {icon}
      <span className="truncate">{label}</span>
    </span>
  )
}

function TypingDots({ label }: { label: string }) {
  return (
    <span className="typing-dots flex gap-1 py-1.5" aria-label={label}>
      <span />
      <span />
      <span />
    </span>
  )
}
