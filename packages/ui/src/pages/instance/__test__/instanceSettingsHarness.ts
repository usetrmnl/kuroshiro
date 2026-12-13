import type { InstanceSettingsResponse, UpdateInstanceSettingsInput } from 'kuroshiro-shared'
import { CONFIGURATION_REDACTION_SENTINEL } from 'kuroshiro-shared'
import { http, HttpResponse } from 'msw'
import { words } from '@/pages/devices/__test__/deviceSettingsHarness'
import { api, apiUrl } from '@/testing/api/server'
import { buildInstanceSettings } from '@/testing/fixtures/instance'

type SettingName = keyof InstanceSettingsResponse
type Override = number | boolean | string | null

/** An override as the server keeps and answers it: text is trimmed, empty text is none, and the API key is only ever the Redaction Sentinel. */
function asAnswered(key: SettingName, override: Override): Override {
  if (typeof override !== 'string')
    return override
  const text = override.trim() || null
  return key === 'assistantApiKey' && text !== null ? CONFIGURATION_REDACTION_SENTINEL : text
}

/**
 * Answers the Instance Settings and takes their changes as the server does: a value overrides, `null` falls back.
 * The changes are answered in the order they came, the first once `holdingFirst` settles.
 */
export function fakeSettings(initial: InstanceSettingsResponse = buildInstanceSettings(), holdingFirst?: Promise<void>) {
  let settings = initial
  const patches: UpdateInstanceSettingsInput[] = []
  let answering = holdingFirst ?? Promise.resolve()
  api.use(
    http.get(apiUrl('settings'), () => HttpResponse.json(settings)),
    http.patch(apiUrl('settings'), async ({ request }) => {
      const patch = await request.json() as UpdateInstanceSettingsInput
      patches.push(patch)
      const changed = (Object.entries(patch) as [SettingName, Override][])
        .map(([key, sent]) => [key, asAnswered(key, sent)] as const)
        .map(([key, override]) => [key, { ...settings[key], override, value: override ?? settings[key].fallbackValue }])
      settings = { ...settings, ...Object.fromEntries(changed) }
      const answer = settings
      const turn = answering
      answering = turn.then(() => {})
      await turn
      return HttpResponse.json(answer)
    }),
  )
  return patches
}

export function readRowIn(root: Element, label: string) {
  return [...root.querySelectorAll('.read-row')].find(row => words(row.querySelector('.label')) === label)
}
