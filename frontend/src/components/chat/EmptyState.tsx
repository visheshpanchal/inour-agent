import { GraduationCap, type LucideIcon } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'

const SUGGESTIONS = [
  'Explain recursion like I am 12',
  'Quiz me on photosynthesis',
  'Help me understand derivatives',
  'What is the difference between TCP and UDP?',
]

interface Props {
  onPick: (text: string) => void
  icon?: LucideIcon
  title?: string
  suggestions?: string[]
}

export function EmptyState({
  onPick,
  icon: Icon = GraduationCap,
  title = 'What do you want to learn today?',
  suggestions = SUGGESTIONS,
}: Props) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 px-4 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Icon className="size-7" />
      </div>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">
          Ask a question, or pick a starting point below.
        </p>
      </div>
      <div className="grid w-full max-w-xl gap-2 sm:grid-cols-2">
        {suggestions.map((s) => (
          <Card
            key={s}
            role="button"
            tabIndex={0}
            onClick={() => onPick(s)}
            onKeyDown={(e) => e.key === 'Enter' && onPick(s)}
            className="cursor-pointer py-0 text-left transition-colors hover:bg-muted"
          >
            <CardContent className="p-3 text-sm">{s}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
