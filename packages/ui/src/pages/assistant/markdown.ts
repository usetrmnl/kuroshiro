import createDOMPurify from 'dompurify'
import { marked } from 'marked'

/*
A reply is text a language model wrote, and what a tool read may have told it what to write. So only
the tags Markdown itself yields are kept, and no image: an address the model made up would be fetched
by the browser and could carry what the conversation holds to another server.
*/
const KEPT_TAGS = [
  'p',
  'br',
  'hr',
  'strong',
  'em',
  'del',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]

const purify = createDOMPurify(window)

purify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
  // Code and a table scroll sideways inside themselves, which the keyboard reaches only on what takes the focus.
  if (node.tagName === 'PRE' || node.tagName === 'TABLE')
    node.setAttribute('tabindex', '0')
})

/** A reply's Markdown as HTML that is safe to put in the page. */
export function renderMarkdown(text: string): string {
  const html = marked.parse(text, { async: false, gfm: true })
  return purify.sanitize(html, { ALLOWED_TAGS: KEPT_TAGS, ALLOWED_ATTR: ['href', 'start', 'align'], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false })
}
