import type { InstanceFacts, InstanceSettingsResponse, UpdateInstanceSettingsInput } from 'kuroshiro-shared'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@/testing/a11y'
import { api, apiErrorResponse, apiUrl } from '@/testing/api/server'
import { fakeShellReads, mountApp } from '@/testing/app'
import { buildInstanceFacts, buildInstanceSettings } from '@/testing/fixtures/instance'
import { expectNoHorizontalOverflow } from '@/testing/overflow'

type Screen = Awaited<ReturnType<typeof mountApp>>

const words = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

/** Answers the Instance Settings and takes a change of the MCP Server switch as the server does: a boolean overrides, `null` falls back. */
function fakeSettings(initial: InstanceSettingsResponse = buildInstanceSettings()) {
  let settings = initial
  const patches: UpdateInstanceSettingsInput[] = []
  api.use(
    http.get(apiUrl('settings'), () => HttpResponse.json(settings)),
    http.patch(apiUrl('settings'), async ({ request }) => {
      const patch = await request.json() as UpdateInstanceSettingsInput
      patches.push(patch)
      if (patch.mcpEnabled !== undefined) {
        const override = patch.mcpEnabled
        settings = { ...settings, mcpEnabled: { ...settings.mcpEnabled, override, value: override ?? settings.mcpEnabled.fallbackValue } }
      }
      return HttpResponse.json(settings)
    }),
  )
  return patches
}

async function mountSettings(instance?: InstanceFacts) {
  fakeShellReads({ instance, devices: [] })
  const screen = await mountApp({ at: '/instance/settings' })
  await expect.element(screen.getByRole('heading', { level: 3, name: 'MCP Server' })).toBeVisible()
  return screen
}

const mcpSwitch = (screen: Screen) => screen.getByRole('switch', { name: 'MCP Server' })
const section = (screen: Screen) => screen.getByRole('region', { name: 'MCP Server' })
const settingRow = (screen: Screen) => mcpSwitch(screen).element().closest('.setting-row')
const shownOf = (screen: Screen) => words(settingRow(screen)?.querySelector('.control-cell'))
const sourceOf = (screen: Screen) => words(settingRow(screen)?.querySelector('.source'))
const noteOf = (screen: Screen) => words(settingRow(screen)?.querySelector('.note'))
const stateOf = (screen: Screen) => words(settingRow(screen)?.querySelector('[role="status"]'))

function readRowOf(screen: Screen, label: string) {
  return [...section(screen).element().querySelectorAll('.read-row')].find(row => words(row.querySelector('.label')) === label)
}
const configurationOf = (screen: Screen) => readRowOf(screen, 'Client configuration')?.querySelector('pre')?.textContent
const configurationNoteOf = (screen: Screen) => words(readRowOf(screen, 'Client configuration')?.querySelector('.note'))

const ON = buildInstanceSettings({ mcpEnabled: { override: true, value: true, fallbackSource: 'default', fallbackValue: false } })
const ON_FROM_ENVIRONMENT = buildInstanceSettings({ mcpEnabled: { override: null, value: true, fallbackSource: 'env', fallbackValue: true } })
const AT_HOME = buildInstanceFacts({ serverUrl: 'http://kuroshiro.lan:3000/' })
const WITH_PASSWORD = buildInstanceFacts({ serverUrl: 'http://kuroshiro.lan:3000', adminPasswordSet: true })

// Spec files share one clipboard, which only CopyValue.spec.ts reads back, so what is written is observed at the browser's own function.
const written = vi.fn<Clipboard['writeText']>(async () => {})

beforeEach(() => {
  written.mockClear()
  const spy = vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(written)
  return () => spy.mockRestore()
})

describe('instance Settings, the MCP Server', () => {
  it('is off by default, says what turning it on allows and shows no way to connect', async () => {
    fakeSettings()
    const screen = await mountSettings()

    await expect.element(mcpSwitch(screen)).not.toBeChecked()
    expect(shownOf(screen)).toBe('Off')
    expect(sourceOf(screen)).toBe('Built-in default')
    expect(noteOf(screen)).toBe('While on, an AI client you run yourself can list, read, create, change and render this Instance\'s Plugins. It is never shown a stored secret and deletes nothing.')
    expect(section(screen).element().querySelector('.read-row')).toBeNull()
  })

  it('saves as it is switched on, then shows the address and a client configuration without a header', async () => {
    const patches = fakeSettings()
    const screen = await mountSettings(AT_HOME)

    await mcpSwitch(screen).click()

    await expect.poll(() => patches).toEqual([{ mcpEnabled: true }])
    await expect.poll(() => sourceOf(screen)).toBe('Set here · Reset to Off')
    await expect.element(mcpSwitch(screen)).toBeChecked()
    expect(shownOf(screen)).toBe('On')
    expect(noteOf(screen)).toBe('An AI client you run yourself can list, read, create, change and render this Instance\'s Plugins. It is never shown a stored secret and deletes nothing.')
    expect(words(readRowOf(screen, 'Address')?.querySelector('code'))).toBe('http://kuroshiro.lan:3000/mcp')
    expect(JSON.parse(configurationOf(screen)!)).toEqual({
      mcpServers: { kuroshiro: { type: 'http', url: 'http://kuroshiro.lan:3000/mcp' } },
    })
    expect(configurationNoteOf(screen)).toBe('For Claude Code, Cursor and other clients that read "mcpServers". No admin password is set, so anyone who can reach this server can connect.')
  })

  it('gives the configuration the header with a placeholder, never the password, when an admin password is set', async () => {
    fakeSettings(ON)
    const screen = await mountSettings(WITH_PASSWORD)

    expect(JSON.parse(configurationOf(screen)!)).toEqual({
      mcpServers: { kuroshiro: { type: 'http', url: 'http://kuroshiro.lan:3000/mcp', headers: { Authorization: 'Bearer YOUR_ADMIN_PASSWORD' } } },
    })
    expect(configurationNoteOf(screen)).toBe('For Claude Code, Cursor and other clients that read "mcpServers". Put the admin password in place of YOUR_ADMIN_PASSWORD; the client\'s configuration then holds it.')
  })

  it('copies the address and the configuration as they are shown', async () => {
    fakeSettings(ON)
    const screen = await mountSettings(WITH_PASSWORD)

    await screen.getByRole('button', { name: 'Copy address' }).click()
    await screen.getByRole('button', { name: 'Copy configuration' }).click()

    await expect.poll(() => written.mock.calls).toEqual([['http://kuroshiro.lan:3000/mcp'], [configurationOf(screen)]])
  })

  it('reads a switch that is on from the environment, and overrides it when it is switched off', async () => {
    const patches = fakeSettings(ON_FROM_ENVIRONMENT)
    const screen = await mountSettings()

    await expect.element(mcpSwitch(screen)).toBeChecked()
    expect(sourceOf(screen)).toBe('From KUROSHIRO_MCP_ENABLED')

    await mcpSwitch(screen).click()

    await expect.poll(() => sourceOf(screen)).toBe('Set here · Reset to On')
    expect(patches).toEqual([{ mcpEnabled: false }])
    await expect.element(mcpSwitch(screen)).not.toBeChecked()
    expect(readRowOf(screen, 'Address')).toBeUndefined()
  })

  it('resets by sending null, and the switch shows the fallback', async () => {
    const patches = fakeSettings(ON)
    const screen = await mountSettings()

    await screen.getByRole('button', { name: 'Reset to Off' }).click()

    await expect.poll(() => sourceOf(screen)).toBe('Built-in default')
    expect(patches).toEqual([{ mcpEnabled: null }])
    await expect.element(mcpSwitch(screen)).not.toBeChecked()
    expect(readRowOf(screen, 'Address')).toBeUndefined()
  })

  it('says why switching it on was not saved, shows no way to connect meanwhile, and saves on "Try again"', async () => {
    const patches = fakeSettings()
    const screen = await mountSettings()
    api.use(http.patch(apiUrl('settings'), () => apiErrorResponse({ statusCode: 500, code: 'internal' }), { once: true }))

    await mcpSwitch(screen).click()

    await expect.poll(() => stateOf(screen)).toBe('Not saved. Something went wrong on the server.')
    await expect.element(mcpSwitch(screen)).toBeChecked()
    expect(sourceOf(screen)).toBe('Built-in default')
    expect(readRowOf(screen, 'Address')).toBeUndefined()

    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect.poll(() => patches).toEqual([{ mcpEnabled: true }])
    await expect.poll(() => readRowOf(screen, 'Address')).toBeDefined()
  })

  it.for([
    ['off', buildInstanceSettings(), buildInstanceFacts()],
    ['on with an admin password', ON, WITH_PASSWORD],
  ] as const)('is accessible and does not overflow while %s', async ([, settings, instance]) => {
    fakeSettings(settings)
    await mountSettings(instance)

    await expectAccessible()
    await expectNoHorizontalOverflow()
  })
})
