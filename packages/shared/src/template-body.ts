import type { TemplateSize } from './api/screens.ts'
import { MASHUP_LAYOUTS } from './api/screens.ts'
import { viewFull } from './screen-shell.ts'

/** The Mashup a slot size is drawn in: the layout made of that size alone, the Template in its first slot. */
function layoutOf(size: Exclude<TemplateSize, 'full'>) {
  return MASHUP_LAYOUTS.find(layout => layout.slots.every(slot => slot.size === size))!
}

/** The body the server puts in the screen shell: the full view, or the Mashup with the Template in its own slot and the others empty. */
export function templateBody(size: TemplateSize, html: string): string {
  if (size === 'full')
    return viewFull(html)
  const { id, slots } = layoutOf(size)
  const views = slots.map((slot, index) => `<div class="view view--${slot.size}">${index === 0 ? html : ''}</div>`)
  return `<div class="mashup mashup--${id}">${views.join('')}</div>`
}
