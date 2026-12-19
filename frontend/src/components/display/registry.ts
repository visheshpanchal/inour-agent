import { createElement, type ReactNode } from 'react'
import type { DisplayItem, DisplayRenderer, PanelApi } from '@/core/types'
import {
  AppRenderer,
  CodeRenderer,
  HtmlRenderer,
  ImageRenderer,
  JsonRenderer,
  MarkdownRenderer,
} from './BuiltinRenderers'

export const BUILTIN_RENDERERS: Record<string, DisplayRenderer> = {
  markdown: MarkdownRenderer,
  code: CodeRenderer,
  json: JsonRenderer,
  html: HtmlRenderer,
  image: ImageRenderer,
  app: AppRenderer,
}

/** Agent-specific renderers win over built-ins; unknown kinds fall back to JSON. */
export function resolveRenderer(
  kind: string,
  agentRenderers?: Record<string, DisplayRenderer>,
): DisplayRenderer {
  return agentRenderers?.[kind] ?? BUILTIN_RENDERERS[kind] ?? JsonRenderer
}

/** Renders a display item with the renderer its kind resolves to. */
export function renderDisplay(
  item: DisplayItem,
  agentRenderers?: Record<string, DisplayRenderer>,
  api?: PanelApi,
): ReactNode {
  return createElement(resolveRenderer(item.kind, agentRenderers), { key: item.id, item, api })
}

/** Kinds that fill the whole panel instead of scrolling. */
export const FULL_BLEED_KINDS = new Set(['html', 'app'])
