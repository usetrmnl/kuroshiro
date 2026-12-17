import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-vue'
import FieldValueRow from '../FieldValueRow.vue'

describe('a Field Value row', () => {
  it('shows a Recipe\'s description as text with its link, and no markup', async () => {
    const description = 'Location in Latitude, find yours <a href="https://www.latlong.net/" class="underline" target="_blank">here</a>.'
    const screen = await render(FieldValueRow, { props: { field: { keyname: 'latitude', name: 'Latitude', fieldType: 'string', description }, secretStored: false, modelValue: '' } })

    const link = screen.getByRole('link', { name: 'here' })
    await expect.element(link).toHaveAttribute('href', 'https://www.latlong.net/')
    await expect.element(link).toHaveAttribute('target', '_blank')
    await expect.element(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(document.body.textContent).toContain('Location in Latitude, find yours here.')
    expect(document.body.textContent).not.toContain('<a')
  })
})
