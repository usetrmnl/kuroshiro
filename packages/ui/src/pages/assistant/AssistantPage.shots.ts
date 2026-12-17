import { http } from 'msw'
import { describe, expect, it } from 'vitest'
import { api, apiErrorResponse, apiUrl } from '@/testing/api/server'
import { fakeShellReads, mountApp } from '@/testing/app'
import { expectPageScreenshots } from '@/testing/screenshots'
import { afterSteps, askByKeyboard, called, fakeAssistant, mountAssistant, refused, RENDERED, said } from './__test__/assistantHarness'

const WEATHER = { id: 'weather', name: 'Morning weather' }

describe('the Assistant page', () => {
  it('with an empty conversation', async () => {
    fakeAssistant()
    const screen = await mountAssistant()
    await expect.element(screen.getByRole('banner').getByRole('link', { name: 'Kitchen' })).toBeVisible()

    await expectPageScreenshots('assistant-empty')
  })

  it('with a turn that created a Plugin, rendered it, was refused a change and answered in Markdown', async () => {
    fakeAssistant([
      called('call-1', 'create-plugin', { kind: 'Poll', name: 'Morning weather' }, WEATHER),
      called('call-2', 'render-plugin', { id: 'weather' }, RENDERED),
      refused('call-3', 'update-plugin', { id: 'weather' }, '{\n  "statusCode": 400,\n  "code": "validation",\n  "fields": [{ "path": "refreshInterval", "message": "At least 5 minutes." }]\n}'),
      said('Created **Morning weather** and rendered it:\n\n1. one Data Source, `forecast`\n2. a `full` Template\n\n| Field | Type | Example |\n|---|---|---|\n| `refreshInterval` | number | 15 |\n| `url` | string | https://api.open-meteo.com/v1/forecast |\n\n```liquid\n<span class="value value--xxxlarge">{{ forecast.current.temperature_2m }} °C</span>\n```\n\nIt is not assigned to a Device yet.'),
    ])
    const screen = await mountAssistant()
    await expect.element(screen.getByRole('banner').getByRole('link', { name: 'Kitchen' })).toBeVisible()
    await askByKeyboard(screen, 'Create a Poll Plugin named "Morning weather" that shows the temperature in Vienna, and render it.')
    await expect.element(screen.getByRole('img', { name: 'Morning weather as rendered' })).toBeVisible()
    await expect.element(screen.getByText('It is not assigned to a Device yet.')).toBeVisible()
    await expect.poll(() => (screen.getByRole('img', { name: 'Morning weather as rendered' }).element() as HTMLImageElement).naturalWidth).toBe(800)
    window.scrollTo({ top: 0 })

    await expectPageScreenshots('assistant-conversation')
  })

  it('with a turn the step limit ended and a turn that failed', async () => {
    fakeAssistant([afterSteps(19), called('call-1', 'get-plugin', { id: 'weather' }, WEATHER), called('call-2', 'update-plugin', { id: 'weather', templates: [] }, WEATHER)])
    const screen = await mountAssistant()
    await expect.element(screen.getByRole('banner').getByRole('link', { name: 'Kitchen' })).toBeVisible()
    await askByKeyboard(screen, 'Keep improving Morning weather until it is perfect.')
    await expect.element(screen.getByText('It stopped after 20 steps. Send a message to let it go on.')).toBeVisible()

    await expectPageScreenshots('assistant-step-limit')

    api.use(http.post(apiUrl('assistant/chat'), () => apiErrorResponse({ statusCode: 413, code: 'payload-too-large' })))
    await askByKeyboard(screen, 'Go on.')
    await expect.element(screen.getByRole('alert')).toBeVisible()
    window.scrollTo({ top: 0 })

    await expectPageScreenshots('assistant-too-large')
  })

  it('while the Assistant is off', async () => {
    fakeShellReads()
    const screen = await mountApp({ at: '/assistant' })
    await expect.element(screen.getByRole('heading', { name: 'The Assistant is off' })).toBeVisible()
    await expect.element(screen.getByRole('banner').getByRole('link', { name: 'Kitchen' })).toBeVisible()

    await expectPageScreenshots('assistant-off')
  })
})
