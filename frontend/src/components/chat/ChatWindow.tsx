import { PanelLeftOpen, PanelRight, RotateCcw, Settings2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Home } from '@/components/home/Home'
import { InputBar } from '@/components/input/InputBar'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { resolveCapabilities } from '@/core/defineAgent'
import { useWorkspace } from '@/hooks/useWorkspace'
import { ChatMessage } from './ChatMessage'
import { ConfigDialog } from './ConfigDialog'
import { EmptyState } from './EmptyState'

export function ChatWindow() {
  const {
    agent,
    activeAgent,
    projects,
    config,
    chat,
    newChat,
    sidebarOpen,
    toggleSidebar,
    panelOpen,
    openPanel,
    openDisplay,
  } = useWorkspace()
  const { messages, displays, isStreaming, error, send, stop } = chat
  const [settingsOpen, setSettingsOpen] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  // Still loading, or an agent this frontend has no profile for.
  if (!agent || !activeAgent) return <Home />
  const project = projects.find((p) => p.id === activeAgent.project_id)
  const last = messages.at(-1)
  const latestDisplay = displays.at(-1)
  const hasPanel = !!agent.output.Panel || !!latestDisplay
  const Input = agent.input.Component ?? InputBar

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        {!sidebarOpen && (
          <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} aria-label="Open sidebar">
            <PanelLeftOpen />
          </Button>
        )}
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <h1 className="truncate font-semibold">{activeAgent.name}</h1>
          {project && <span className="truncate text-sm text-muted-foreground">{project.name}</span>}
        </div>
        <Button variant="ghost" size="sm" onClick={newChat} disabled={!messages.length}>
          <RotateCcw /> New chat
        </Button>
        {agent.config.Panel && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setSettingsOpen(true)}
            aria-label="Agent settings"
            title="Agent settings"
          >
            <Settings2 />
          </Button>
        )}
        {!panelOpen && hasPanel && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => (latestDisplay ? openDisplay(latestDisplay.id) : openPanel())}
            aria-label="Open display panel"
          >
            <PanelRight />
          </Button>
        )}
      </header>

      <main className="min-h-0 flex-1">
        {messages.length === 0 ? (
          <EmptyState
            onPick={(text) => void send(text)}
            icon={agent.icon}
            title={agent.input.emptyTitle}
            suggestions={agent.input.suggestions}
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
                  agentName={activeAgent.name}
                  displays={displays}
                  onOpenDisplay={openDisplay}
                  partRenderers={agent.output.parts}
                />
              ))}
              <div ref={bottomRef} />
            </div>
          </ScrollArea>
        )}
      </main>

      <footer className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-4">
        {error && <p className="mb-2 text-sm text-destructive">{error}</p>}
        <Input
          capabilities={resolveCapabilities(agent, config)}
          placeholder={agent.input.placeholder}
          isStreaming={isStreaming}
          onSend={(input) => void send(input)}
          onStop={stop}
        />
      </footer>

      <ConfigDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}
