import { describe, expect, it } from 'vitest'
import { fakeShellReads, mountApp } from '@/testing/app'
import { buildAlert, buildAlertsList } from '@/testing/fixtures/alerts'
import { buildInstanceFacts } from '@/testing/fixtures/instance'
import { expectScreenshot } from '@/testing/screenshots'
import { THEMES } from '@/testing/theme'
import { resetViewport, resizeTo } from '@/testing/viewport'
import StandInPage from './__test__/examples/StandInPage.vue'

// The gallery is shot at desktop width; the bar with both an Alert count and "Sign out" on the narrowest phone is shot here.
describe('bar baselines', () => {
  it.for(THEMES)('the bar on a 320 px phone with twelve Alerts and "Sign out" in %s', async (theme) => {
    fakeShellReads({
      instance: buildInstanceFacts({ adminPasswordSet: true }),
      alerts: buildAlertsList({ active: Array.from({ length: 12 }, (_, index) => buildAlert({ id: `alert-${index}` })) }),
    })
    await resizeTo(320, 568)
    try {
      const screen = await mountApp({ at: '/plugins', routes: [{ path: '/plugins', component: StandInPage }], theme })
      await expect.element(screen.getByRole('link', { name: '12 Alerts firing' })).toBeVisible()

      await expectScreenshot(screen.getByRole('banner'), `bar-phone-alerts-sign-out-${theme}`)
    }
    finally {
      await resetViewport()
    }
  })
})
