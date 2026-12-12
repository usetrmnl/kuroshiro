import { describe, expect, it } from 'vitest'
import { templateBody } from '../template-body.ts'

describe('templateBody', () => {
  it('puts the full size in a full view', () => {
    expect(templateBody('full', '<p>x</p>')).toBe('<div class="view view--full"><p>x</p></div>')
  })

  it.each(['half_horizontal', 'half_vertical', 'quadrant'] as const)('draws %s in the first slot of the Mashup made of that size, the others empty', (size) => {
    const body = templateBody(size, '<p>x</p>')
    expect(body).toContain(`<div class="view view--${size}"><p>x</p></div>`)
    expect(body.match(/<p>x<\/p>/g)).toHaveLength(1)
    expect(body).toContain('class="mashup mashup--')
  })
})
