import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '../markdown'

function rendered(text: string) {
  const holder = document.createElement('div')
  holder.innerHTML = renderMarkdown(text)
  return holder
}

describe('renderMarkdown', () => {
  it('renders what Markdown is used for in a reply', () => {
    const reply = rendered('Done. **Morning weather** has:\n\n- a `full` Template\n- one Data Source\n\n```liquid\n{{ temperature }}\n```')
    expect(reply.querySelector('strong')?.textContent).toBe('Morning weather')
    expect([...reply.querySelectorAll('li')].map(item => item.textContent)).toEqual(['a full Template', 'one Data Source'])
    expect(reply.querySelector('pre code')?.textContent).toBe('{{ temperature }}\n')
  })

  it('opens a link in another tab without handing over the opener', () => {
    const link = rendered('See [the docs](https://example.com/docs).').querySelector('a')!
    expect(link.getAttribute('href')).toBe('https://example.com/docs')
    expect(link.target).toBe('_blank')
    expect(link.rel).toBe('noopener noreferrer')
  })

  it('drops scripts, handlers and script addresses', () => {
    const reply = rendered('<script>window.pwned = true</script><p onclick="pwn()">Hi</p> [x](javascript:alert(1)) <iframe src="https://example.com"></iframe>')
    expect(reply.querySelector('script, iframe')).toBeNull()
    expect(reply.querySelector('[onclick]')).toBeNull()
    expect(reply.querySelector('a')?.getAttribute('href') ?? '').not.toContain('javascript')
  })

  it('drops the data and ARIA attributes a model writes', () => {
    const reply = rendered('<p aria-hidden="true" aria-label="Saved" data-state="done">Hi</p> <a href="https://example.com" aria-label="Kuroshiro" data-to="x">there</a>')
    const attributes = [...reply.querySelectorAll('*')].flatMap(element => element.getAttributeNames())
    expect(attributes.filter(name => name.startsWith('aria-') || name.startsWith('data-'))).toEqual([])
    expect(reply.textContent).toContain('Hi')
  })

  it('fetches no image the model names', () => {
    const reply = rendered('![chart](https://example.com/leak.png?data=secret) <img src="https://example.com/x.png">')
    expect(reply.querySelector('img')).toBeNull()
  })
})
