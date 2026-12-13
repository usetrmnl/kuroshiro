import type { WatchSource } from 'vue'
import { onBeforeUnmount, onMounted, watch } from 'vue'

/** How far from the page's end still counts as being at it. */
const AT_THE_END_PX = 80

/**
 * Keeps the end of the page in view as `changes` adds to it, for as long as the admin is at the end.
 * Once they scroll up to read, the page stays where they put it.
 */
export function useFollowNewest(changes: WatchSource) {
  const page = document.documentElement
  let atTheEnd = true

  function noteWhereTheAdminIs() {
    atTheEnd = window.innerHeight + window.scrollY >= page.scrollHeight - AT_THE_END_PX
  }

  onMounted(() => window.addEventListener('scroll', noteWhereTheAdminIs, { passive: true }))
  onBeforeUnmount(() => window.removeEventListener('scroll', noteWhereTheAdminIs))

  watch(changes, () => {
    if (atTheEnd)
      window.scrollTo({ top: page.scrollHeight })
  }, { flush: 'post' })
}
