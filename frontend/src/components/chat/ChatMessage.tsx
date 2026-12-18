import { GraduationCap, PanelRight, User, type LucideIcon } from 'lucide-react'
import Markdown from 'react-markdown'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import type { DisplayItem } from '@/types/agent'
import type { Message } from '@/types/chat'

interface Props {
  message: Message
  streaming?: boolean
  /** Assistant avatar icon; each agent passes its own. */
  icon?: LucideIcon
  /** All display items in the conversation, used to label this message's display chips. */
  displays?: DisplayItem[]
  onOpenDisplay?: (id: string) => void
}

export function ChatMessage({
  message,
  streaming,
  icon: AgentIcon = GraduationCap,
  displays = [],
  onOpenDisplay,
}: Props) {
  const isUser = message.role === 'user'
  const ownDisplays = displays.filter((d) => message.displayIds?.includes(d.id))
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
        {isUser ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : message.content ? (
          <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1.5">
            <Markdown>{message.content}</Markdown>
          </div>
        ) : streaming || !ownDisplays.length ? (
          <TypingDots />
        ) : null}
        {streaming && message.content && <span className="caret" aria-hidden />}
        {ownDisplays.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ownDisplays.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onOpenDisplay?.(d.id)}
                className="flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
              >
                <PanelRight className="size-3.5" /> {d.title}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function TypingDots() {
  return (
    <span className="typing-dots flex gap-1 py-1.5" aria-label="Tutor is typing">
      <span />
      <span />
      <span />
    </span>
  )
}
