import Markdown from 'react-markdown'
import { SandboxedApp } from '@/components/output/SandboxedApp'
import type { DisplayRendererProps } from '@/core/types'

export function MarkdownRenderer({ item }: DisplayRendererProps<string>) {
  return (
    <div className="prose prose-sm dark:prose-invert max-w-none p-6">
      <Markdown>{item.data}</Markdown>
    </div>
  )
}

export function CodeRenderer({ item }: DisplayRendererProps<string | { code: string; language?: string }>) {
  const code = typeof item.data === 'string' ? item.data : item.data.code
  return (
    <pre className="m-4 overflow-x-auto rounded-lg bg-muted p-4 font-mono text-xs leading-relaxed">
      <code>{code}</code>
    </pre>
  )
}

export function JsonRenderer({ item }: DisplayRendererProps) {
  return (
    <pre className="m-4 overflow-x-auto rounded-lg bg-muted p-4 font-mono text-xs leading-relaxed">
      {JSON.stringify(item.data, null, 2)}
    </pre>
  )
}

/** Agent-produced HTML runs in a sandboxed iframe with scripts allowed but no same-origin access. */
export function HtmlRenderer({ item }: DisplayRendererProps<string>) {
  return (
    <iframe
      title={item.title}
      srcDoc={item.data}
      sandbox="allow-scripts"
      className="size-full border-0 bg-white"
    />
  )
}

export function ImageRenderer({ item }: DisplayRendererProps<string | { src: string; alt?: string }>) {
  const { src, alt } = typeof item.data === 'string' ? { src: item.data, alt: '' } : item.data
  return (
    <div className="flex justify-center p-4">
      <img src={src} alt={alt || item.title} className="max-w-full rounded-lg" />
    </div>
  )
}

interface AppData {
  html?: string
  src?: string
  /** Handed to the page through the bridge. */
  data?: unknown
}

/**
 * A sandboxed HTML app that can talk back: `inour.send(text)` in the page sends a chat message
 * to the agent. Every other action is ignored here; custom panels can handle more.
 */
export function AppRenderer({ item, api }: DisplayRendererProps<AppData>) {
  return (
    <SandboxedApp
      title={item.title}
      html={item.data.html}
      src={item.data.src}
      data={item.data.data}
      onAction={(action) => {
        const text = (action.payload as { text?: unknown } | undefined)?.text
        if (action.type === 'send' && typeof text === 'string') api?.send(text)
      }}
    />
  )
}
