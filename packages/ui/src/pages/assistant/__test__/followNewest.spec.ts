import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@/testing/mount'
import { useFollowNewest } from '../followNewest'

const WINDOW_HEIGHTS_PER_MESSAGE = 2

async function mountConversation() {
  const messages = ref(1)
  const Conversation = defineComponent(() => {
    useFollowNewest(messages)
    return () => Array.from({ length: messages.value }, (_, index) =>
      h('p', { style: { height: `${window.innerHeight * WINDOW_HEIGHTS_PER_MESSAGE}px` } }, `Message ${index + 1}`))
  })
  await mount(Conversation)
  return { say: () => messages.value++ }
}

const pageHeight = () => document.documentElement.scrollHeight
const pageEnd = () => pageHeight() - window.innerHeight

/** Scrolls and waits for the scroll event, which the browser sends a frame later: left unawaited, it reaches the next test's page. */
async function scrollTo(top: number) {
  if (window.scrollY === top)
    return
  const scrolled = new Promise(resolve => window.addEventListener('scroll', resolve, { once: true }))
  window.scrollTo({ top })
  await scrolled
}

describe('useFollowNewest', () => {
  afterEach(() => scrollTo(0))

  it('keeps the end of the page in view as the conversation grows', async () => {
    const conversation = await mountConversation()

    conversation.say()
    await expect.poll(() => window.scrollY).toBeGreaterThan(0)
    expect(window.scrollY).toBeCloseTo(pageEnd(), 0)

    const before = pageHeight()
    conversation.say()
    await expect.poll(pageHeight).toBeGreaterThan(before)
    await expect.poll(() => Math.abs(window.scrollY - pageEnd())).toBeLessThan(1)
  })

  it('stays where the admin scrolled up to', async () => {
    const conversation = await mountConversation()
    conversation.say()
    await expect.poll(() => window.scrollY).toBeGreaterThan(0)
    await scrollTo(100)

    const before = pageHeight()
    conversation.say()
    await expect.poll(pageHeight).toBeGreaterThan(before)

    expect(window.scrollY).toBe(100)
  })

  it('follows again once the admin is back at the end', async () => {
    const conversation = await mountConversation()
    conversation.say()
    await expect.poll(() => window.scrollY).toBeGreaterThan(0)
    await scrollTo(100)
    await scrollTo(pageEnd() - 40)

    const before = pageHeight()
    conversation.say()
    await expect.poll(pageHeight).toBeGreaterThan(before)

    await expect.poll(() => Math.abs(window.scrollY - pageEnd())).toBeLessThan(1)
  })
})
