import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DisplayRendererProps } from '@/types/agent'
import { CodeRenderer, JsonRenderer, MarkdownRenderer } from './BuiltinRenderers'
import { BUILTIN_RENDERERS, renderDisplay, resolveRenderer } from './registry'

const Custom = ({ item }: DisplayRendererProps<string>) => <p>custom:{item.data}</p>

describe('resolveRenderer', () => {
  it('registers all built-in kinds', () => {
    expect(Object.keys(BUILTIN_RENDERERS).sort()).toEqual(
      ['code', 'html', 'image', 'json', 'markdown'].sort(),
    )
  })

  it('returns the built-in renderer for a known kind', () => {
    expect(resolveRenderer('markdown')).toBe(MarkdownRenderer)
    expect(resolveRenderer('code', {})).toBe(CodeRenderer)
  })

  it('prefers agent renderers over built-ins', () => {
    expect(resolveRenderer('markdown', { markdown: Custom })).toBe(Custom)
  })

  it('uses agent renderers for new kinds', () => {
    expect(resolveRenderer('quiz', { quiz: Custom })).toBe(Custom)
  })

  it('falls back to JSON for unknown kinds', () => {
    expect(resolveRenderer('mystery')).toBe(JsonRenderer)
  })
})

describe('renderDisplay', () => {
  it('renders the item with its resolved renderer', () => {
    render(<>{renderDisplay({ id: '1', kind: 'quiz', title: 'Q', data: 'hello' }, { quiz: Custom })}</>)
    expect(screen.getByText('custom:hello')).toBeInTheDocument()
  })
})
