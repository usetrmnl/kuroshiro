import type { InstanceFacts, InstanceSettingsResponse } from 'kuroshiro-shared'
import { CONFIGURATION_REDACTION_SENTINEL } from 'kuroshiro-shared'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { api, apiUrl } from '@/testing/api/server'
import { fakeShellReads, mountApp } from '@/testing/app'
import { buildAssistantModels } from '@/testing/fixtures/assistant'
import { buildDeviceDetail, buildDeviceSummary } from '@/testing/fixtures/devices'
import { buildInstanceFacts, buildInstanceSettings } from '@/testing/fixtures/instance'
import { expectPageScreenshots } from '@/testing/screenshots'

const KITCHEN = buildDeviceSummary({ id: 'kitchen', name: 'Kitchen' })

async function mountSettingsShot(instance: InstanceFacts, settings: InstanceSettingsResponse) {
  fakeShellReads({ instance, devices: [KITCHEN] })
  api.use(
    http.get(apiUrl('devices/kitchen'), () => HttpResponse.json(buildDeviceDetail({ ...KITCHEN, refreshRate: 900 }))),
    http.get(apiUrl('settings'), () => HttpResponse.json(settings)),
  )
  const screen = await mountApp({ at: '/instance/settings' })
  await expect.element(screen.getByText(`Kuroshiro ${instance.version}`)).toBeVisible()
  return screen
}

describe('instance Settings', () => {
  it('with Notifications set up, a threshold set here and an age from the environment', async () => {
    const screen = await mountSettingsShot(
      buildInstanceFacts({ version: '0.18.0', notifications: { configured: true, appriseUrl: 'http://apprise:8000' } }),
      buildInstanceSettings({
        offlineMultiplier: { override: 4, value: 4, fallbackSource: 'default', fallbackValue: 3 },
        deviceLogRetentionDays: { override: null, value: 14, fallbackSource: 'env', fallbackValue: 14 },
      }),
    )
    await expect.element(screen.getByRole('banner').getByRole('link', { name: 'Kitchen' })).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Reset to 3' })).toBeVisible()
    await expect.element(screen.getByText('Kitchen polls every 15 minutes', { exact: false })).toBeVisible()

    await expectPageScreenshots('instance-settings')
  })

  it('with the MCP Server on and an admin password set', async () => {
    const screen = await mountSettingsShot(
      buildInstanceFacts({ version: '0.26.0', adminPasswordSet: true }),
      buildInstanceSettings({ mcpEnabled: { override: true, value: true, fallbackSource: 'default', fallbackValue: false } }),
    )
    await expect.element(screen.getByRole('button', { name: 'Copy configuration' })).toBeVisible()

    await expectPageScreenshots('instance-settings-mcp-server')
  })

  it('with the Assistant set up: a base URL from the environment, a model set here and a key', async () => {
    api.use(http.get(apiUrl('assistant/models'), () => HttpResponse.json(buildAssistantModels())))
    const screen = await mountSettingsShot(
      buildInstanceFacts({ version: '0.27.0', assistantEnabled: true }),
      buildInstanceSettings({
        assistantBaseUrl: { override: null, value: 'http://ollama:11434/v1', fallbackSource: 'env', fallbackValue: 'http://ollama:11434/v1' },
        assistantModel: { override: 'llama3.1', value: 'llama3.1', fallbackSource: 'default', fallbackValue: null },
        assistantApiKey: { override: CONFIGURATION_REDACTION_SENTINEL, value: CONFIGURATION_REDACTION_SENTINEL, fallbackSource: 'default', fallbackValue: null },
      }),
    )
    await expect.element(screen.getByRole('button', { name: 'Test connection' })).toBeVisible()

    await expectPageScreenshots('instance-settings-assistant')
  })
})
