import type { DeviceModelRead } from 'kuroshiro-shared'
import { afterEach, describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { expectAccessible } from '@/testing/a11y'
import { buildDeviceModel } from '@/testing/fixtures/device-models'
import { expectNoHorizontalOverflow } from '@/testing/overflow'
import { resetViewport, resizeTo } from '@/testing/viewport'
import { fakeFirmware, mountUpload } from './firmwareHarness'

const MANY: DeviceModelRead[] = [
  buildDeviceModel({ name: 'og_plus', label: 'TRMNL OG' }),
  buildDeviceModel({ name: 'v2', label: 'TRMNL X', usedBy: [{ id: 'd1', name: 'Kitchen' }] }),
  ...Array.from({ length: 65 }, (_, at) => buildDeviceModel({ name: `model_${at}`, label: `Reader ${String(at).padStart(2, '0')}` })),
  buildDeviceModel({ name: 'og_png', label: 'TRMNL OG (1-bit)' }),
]

function labels(screen: Awaited<ReturnType<typeof mountUpload>>) {
  return screen.getByRole('checkbox').elements().map(box => (box.closest('label')?.textContent ?? '').trim())
}

afterEach(resetViewport)

describe('the Device Model checklist of an upload', () => {
  it('lists the Device Models a Device uses first, and the others after them', async () => {
    fakeFirmware({ models: MANY })
    const screen = await mountUpload()

    const shown = labels(screen)
    expect(shown[0]).toBe('TRMNL X')
    expect(shown).toHaveLength(68)
  })

  it('leaves only what matches, with what is ticked, when something is typed', async () => {
    fakeFirmware({ models: MANY })
    const screen = await mountUpload()

    await screen.getByRole('checkbox', { name: 'Reader 07' }).click()
    await userEvent.fill(screen.getByRole('searchbox', { name: 'Find a Device Model' }), 'OG')

    expect(labels(screen)).toEqual(['TRMNL X', 'TRMNL OG', 'Reader 07', 'TRMNL OG (1-bit)'])
    await expect.element(screen.getByRole('checkbox', { name: 'Reader 07' })).toBeChecked()
  })

  it('says so when nothing is called what was typed', async () => {
    fakeFirmware({ models: MANY })
    const screen = await mountUpload()

    await userEvent.fill(screen.getByRole('searchbox', { name: 'Find a Device Model' }), 'zzz')
    await expect.element(screen.getByText('No Device Model is called “zzz”.')).toBeVisible()
  })

  it('sends a Device Model that was ticked and then filtered away', async () => {
    const faked = fakeFirmware({ models: MANY })
    const screen = await mountUpload()

    await screen.getByRole('checkbox', { name: 'Reader 07' }).click()
    await userEvent.fill(screen.getByRole('searchbox', { name: 'Find a Device Model' }), 'OG')
    await userEvent.upload(screen.getByLabelText('Choose file'), new File([new Uint8Array(16)], 'a.bin'))
    await screen.getByRole('textbox', { name: 'Version' }).fill('3.0.0')
    await screen.getByRole('button', { name: 'Upload Firmware' }).click()

    await expect.poll(() => faked.uploads).toHaveLength(1)
    expect(faked.uploads[0]?.compatibleModels).toEqual(['model_7'])
  })

  it('is under 1800 px high on a phone before anything is typed, and accessible', async () => {
    fakeFirmware({ models: MANY })
    await resizeTo(390, 844)
    const screen = await mountUpload()

    await expect.element(screen.getByRole('button', { name: 'Upload Firmware' })).toBeVisible()
    expect(document.documentElement.scrollHeight).toBeLessThan(1800)
    await expectAccessible()
    await expectNoHorizontalOverflow()
  })
})
