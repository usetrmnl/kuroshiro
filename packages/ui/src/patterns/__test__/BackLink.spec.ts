import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { withCoarsePointer } from '@/testing/media'
import { mountPage } from '@/testing/mount'
import BackLink from '../BackLink.vue'

const Page = defineComponent(() => () => h('main', [
  h('p', 'Above'),
  h(BackLink, { to: '/devices' }, () => 'Devices'),
  h('p', 'Below'),
]))

describe('the back link', () => {
  it('is the link 20 px above and below its text under a coarse pointer', async () => {
    const screen = await mountPage({ routes: ['/', '/devices'].map(path => ({ path, component: Page })), at: '/' })
    const link = screen.getByRole('link', { name: 'Devices' }).element()

    await withCoarsePointer(async () => {
      const box = link.getBoundingClientRect()
      const x = box.left + box.width / 2
      const middle = box.top + box.height / 2
      expect(document.elementFromPoint(x, middle - 20)).toBe(link)
      expect(document.elementFromPoint(x, middle + 20)).toBe(link)
    })
  })

  it('does not widen its hit area under a fine pointer', async () => {
    const screen = await mountPage({ routes: ['/', '/devices'].map(path => ({ path, component: Page })), at: '/' })
    const link = screen.getByRole('link', { name: 'Devices' }).element()
    const box = link.getBoundingClientRect()

    expect(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2 - 20)).not.toBe(link)
  })
})
