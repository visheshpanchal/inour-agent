import { PanelLeftOpen, PanelRight, RotateCcw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useWorkspace } from '@/hooks/useWorkspace'
import { ChatInput } from './ChatInput'
import { ChatMessage } from './ChatMessage'
import { EmptyState } from './EmptyState'

export function ChatWindow() {
  const { agent, chat, newChat, sidebarOpen, toggleSidebar, activeDisplay, openDisplay } =
    useWorkspace()
  const { messages, displays, isStreaming, error, send, stop } = chat
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  const last = messages.at(-1)
  const latestDisplay = displays.at(-1)

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        {!sidebarOpen && (
          <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} aria-label="Open sidebar">
            <PanelLeftOpen />
          </Button>
        )}
        <h1 className="flex-1 truncate font-semibold">{agent.name}</h1>
        <Button variant="ghost" size="sm" onClick={newChat} disabled={!messages.length}>
          <RotateCcw /> New chat
        </Button>
        {!activeDisplay && latestDisplay && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => openDisplay(latestDisplay.id)}
            aria-label="Open display panel"
          >
            <PanelRight />
          </Button>
        )}
      </header>

      <main className="min-h-0 flex-1">
        {messages.length === 0 ? (
          <EmptyState
            onPick={send}
            icon={agent.icon}
            title={agent.emptyTitle}
            suggestions={agent.suggestions}
          />
        ) : (
          <ScrollArea className="h-full">
            <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6">
              {messages.map((m) => (
                <ChatMessage
                  key={m.id}
                  message={m}
                  streaming={isStreaming && m.id === last?.id}
                  icon={agent.icon}
                  displays={displays}
                  onOpenDisplay={openDisplay}
                />
              ))}
              <div ref={bottomRef} />
            </div>
          </ScrollArea>
        )}
      </main>

      <footer className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-4">
        {error && <p className="mb-2 text-sm text-destructive">{error}</p>}
        <ChatInput
          onSend={send}
          onStop={stop}
          isStreaming={isStreaming}
          placeholder={agent.placeholder}
        />
      </footer>
    </div>
  )
}
