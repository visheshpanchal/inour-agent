import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DisplayItem } from '@/core/types'
import {
  AppRenderer,
  CodeRenderer,
  HtmlRenderer,
  ImageRenderer,
  JsonRenderer,
  MarkdownRenderer,
} from '@/components/display/BuiltinRenderers'

const item = <T,>(kind: string, data: T, title = 'Title'): DisplayItem<T> => ({
  id: '1',
  kind,
  title,
  data,
})

describe('built-in renderers', () => {
  it('MarkdownRenderer renders markdown', () => {
    render(<MarkdownRenderer item={item('markdown', '# Heading\n\n**bold**')} />)
    expect(screen.getByRole('heading', { name: 'Heading' })).toBeInTheDocument()
    expect(screen.getByText('bold').tagName).toBe('STRONG')
  })

  it('CodeRenderer accepts a plain string', () => {
    render(<CodeRenderer item={item('code', 'print(1)')} />)
    expect(screen.getByText('print(1)').tagName).toBe('CODE')
  })

  it('CodeRenderer accepts a {code, language} object', () => {
    render(<CodeRenderer item={item('code', { code: 'let x', language: 'ts' })} />)
    expect(screen.getByText('let x')).toBeInTheDocument()
  })

  it('JsonRenderer pretty-prints data', () => {
    const { container } = render(<JsonRenderer item={item('json', { a: [1, 2] })} />)
    expect(container.querySelector('pre')?.textContent).toBe(
      JSON.stringify({ a: [1, 2] }, null, 2),
    )
  })

  it('HtmlRenderer sandboxes HTML in an iframe without same-origin', () => {
    render(<HtmlRenderer item={item('html', '<b>hi</b>', 'Page')} />)
    const frame = screen.getByTitle('Page')
    expect(frame.tagName).toBe('IFRAME')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
    expect(frame).toHaveAttribute('srcdoc', '<b>hi</b>')
  })

  it('ImageRenderer accepts a URL string and uses the title as alt', () => {
    render(<ImageRenderer item={item('image', 'https://x.test/a.png', 'Diagram')} />)
    expect(screen.getByRole('img', { name: 'Diagram' })).toHaveAttribute(
      'src',
      'https://x.test/a.png',
    )
  })

  it('ImageRenderer accepts {src, alt}', () => {
    render(<ImageRenderer item={item('image', { src: '/b.png', alt: 'A cat' })} />)
    expect(screen.getByRole('img', { name: 'A cat' })).toHaveAttribute('src', '/b.png')
  })

  it('ImageRenderer falls back to title when alt is empty', () => {
    render(<ImageRenderer item={item('image', { src: '/c.png' }, 'Fallback')} />)
    expect(screen.getByRole('img', { name: 'Fallback' })).toBeInTheDocument()
  })

  it('AppRenderer runs the app sandboxed with the bridge added', () => {
    render(<AppRenderer item={item('app', { html: '<p>app</p>' }, 'Board')} />)
    const frame = screen.getByTitle('Board')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-forms')
    expect(frame.getAttribute('srcdoc')).toContain('window.inour')
    expect(frame.getAttribute('srcdoc')).toContain('<p>app</p>')
  })

  it('AppRenderer can load an app by URL', () => {
    render(<AppRenderer item={item('app', { src: 'https://app.test/' }, 'Remote')} />)
    expect(screen.getByTitle('Remote')).toHaveAttribute('src', 'https://app.test/')
  })
})
