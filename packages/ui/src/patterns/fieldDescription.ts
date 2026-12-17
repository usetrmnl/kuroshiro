/** A run of a Plugin Field's description: plain text, or the text of a link to `href`. */
export interface DescriptionPart {
  text: string
  href?: string
}

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' }

function decode(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec?: string, hex?: string, name?: string) => {
    if (name)
      return NAMED_ENTITIES[name.toLowerCase()] ?? whole
    const code = dec ? Number.parseInt(dec, 10) : Number.parseInt(hex ?? '', 16)
    return code > 0 && code <= 0x10FFFF && !(code >= 0xD800 && code <= 0xDFFF) ? String.fromCodePoint(code) : whole
  })
}

/** The address of an `<a>` tag's `href`, when it is an `http:` or `https:` one. */
function safeHref(attributes: string): string | undefined {
  const match = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attributes)
  const raw = decode(match?.slice(1).find(Boolean) ?? '').trim()
  try {
    const { protocol } = new URL(raw)
    return protocol === 'http:' || protocol === 'https:' ? raw : undefined
  }
  catch {
    return undefined
  }
}

const TAG = /<(\/?)([a-z][a-z0-9-]*)((?:[\s/](?:"[^"]*"|'[^']*'|[^>"'])*)?)>/gi
const DROPPED_WITH_CONTENT = new Set(['script', 'style'])

/** What the text between tags is, with the link it sits in. */
interface Reading {
  parts: DescriptionPart[]
  href?: string
  skipping?: string
}

function add(reading: Reading, raw: string) {
  const text = reading.skipping ? '' : decode(raw)
  const last = reading.parts.at(-1)
  if (!text)
    return
  if (last && last.href === reading.href)
    last.text += text
  else
    reading.parts.push(reading.href ? { text, href: reading.href } : { text })
}

function readTag(reading: Reading, closing: boolean, name: string, attributes: string) {
  if (reading.skipping)
    reading.skipping = closing && name === reading.skipping ? undefined : reading.skipping
  else if (!closing && DROPPED_WITH_CONTENT.has(name))
    reading.skipping = name
  else if (name === 'a')
    reading.href = closing ? undefined : safeHref(attributes)
}

/**
 * What a Plugin Field's description shows. TRMNL writes them as HTML, mostly links: the text is kept, each `<a href>`
 * to an `http:` or `https:` address stays a link, and every other tag is dropped. The result is data for the template
 * to render as elements, so nothing a Recipe sent ever reaches `v-html`.
 */
export function describeField(description: string): DescriptionPart[] {
  const reading: Reading = { parts: [] }
  let from = 0
  for (const tag of description.matchAll(TAG)) {
    add(reading, description.slice(from, tag.index))
    from = tag.index + tag[0].length
    readTag(reading, tag[1] === '/', (tag[2] ?? '').toLowerCase(), tag[3] ?? '')
  }
  add(reading, description.slice(from))
  return reading.parts
}
