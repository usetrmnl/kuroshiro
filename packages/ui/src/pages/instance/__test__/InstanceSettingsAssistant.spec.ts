import type { AssistantTestResponse, InstanceSettingsResponse, InstanceSettingValue } from 'kuroshiro-shared'
import type { Screen } from '@/pages/devices/__test__/deviceSettingsHarness'
import { CONFIGURATION_REDACTION_SENTINEL } from 'kuroshiro-shared'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { held, noteOf, rowOf, sideOf, stateOf, words } from '@/pages/devices/__test__/deviceSettingsHarness'
import { expectAccessible } from '@/testing/a11y'
import { api, apiErrorResponse, apiUrl } from '@/testing/api/server'
import { fakeShellReads, mountApp } from '@/testing/app'
import { buildAssistantModels } from '@/testing/fixtures/assistant'
import { buildInstanceFacts, buildInstanceSettings } from '@/testing/fixtures/instance'
import { expectNoHorizontalOverflow } from '@/testing/overflow'
import { fakeSettings } from './instanceSettingsHarness'

const OLLAMA = 'http://ollama:11434/v1'

const setHere = (value: string): InstanceSettingValue<string | null> => ({ override: value, value, fallbackSource: 'default', fallbackValue: null })
const fromEnvironment = (value: string): InstanceSettingValue<string | null> => ({ override: null, value, fallbackSource: 'env', fallbackValue: value })

const ON = buildInstanceSettings({ assistantBaseUrl: setHere(OLLAMA), assistantModel: setHere('llama3.1') })
const ON_WITH_KEY = buildInstanceSettings({ ...ON, assistantApiKey: setHere(CONFIGURATION_REDACTION_SENTINEL) })
const FROM_ENVIRONMENT = buildInstanceSettings({
  assistantBaseUrl: fromEnvironment('https://openrouter.ai/api/v1'),
  assistantModel: fromEnvironment('anthropic/claude-sonnet-4.5'),
  assistantApiKey: fromEnvironment(CONFIGURATION_REDACTION_SENTINEL),
})

interface FakedProvider {
  models?: string[]
  test?: AssistantTestResponse
}

/** Answers the two provider checks and keeps what was asked, in the order it came. */
function fakeProvider({ models = [], test = { result: 'works' } }: FakedProvider = {}) {
  const asked: string[] = []
  api.use(
    http.get(apiUrl('assistant/models'), () => {
      asked.push('models')
      return HttpResponse.json(buildAssistantModels({ models }))
    }),
    http.post(apiUrl('assistant/test'), () => {
      asked.push('test')
      return HttpResponse.json(test)
    }),
  )
  return asked
}

async function mountSettings(settings?: InstanceSettingsResponse, holdingFirst?: Promise<void>) {
  const patches = fakeSettings(settings, holdingFirst)
  fakeShellReads({ devices: [] })
  const screen = await mountApp({ at: '/instance/settings' })
  await expect.element(screen.getByRole('heading', { level: 3, name: 'Assistant' })).toBeVisible()
  return { screen, patches }
}

const section = (screen: Screen) => screen.getByRole('region', { name: 'Assistant' })
const baseUrl = (screen: Screen) => screen.getByRole('textbox', { name: 'Base URL' })
// With suggestions the field is a combobox, without them a textbox: the label finds it either way.
const model = (screen: Screen) => screen.getByLabelText('Model', { exact: true })
const apiKey = (screen: Screen) => screen.getByLabelText('API key', { exact: true })
const testButton = (screen: Screen) => screen.getByRole('button', { name: 'Test connection' })
const underSection = (screen: Screen) => [...section(screen).element().querySelectorAll(':scope > p')].map(words)
const offered = (screen: Screen) => [...(model(screen).element() as HTMLInputElement).list?.options ?? []].map(option => option.value)
const connection = (screen: Screen) => words(rowOf(screen, 'Connection')?.querySelector('[role="status"]'))

describe('instance Settings, the Assistant', () => {
  it('is off with nothing set, says so and says what would leave the Instance', async () => {
    const asked = fakeProvider()
    const { screen } = await mountSettings()

    await expect.element(baseUrl(screen)).toHaveValue('')
    await expect.element(model(screen)).toHaveValue('')
    expect(['Base URL', 'Model', 'API key'].map(label => sideOf(screen, label))).toEqual(['Not set', 'Not set', 'Not set'])
    expect(underSection(screen)).toEqual([
      'The Assistant is off until a base URL and a model are set.',
      'Plugin Templates and the data the Assistant\'s tools read are sent to this provider: Field Values that are not passwords, and what a Data Source answered. Data Source header values, password Field Values and the Webhook Token are hidden. A secret written into a Data Source\'s URL or body is sent.',
    ])
    expect(rowOf(screen, 'Connection')).toBeUndefined()
    expect(asked).toEqual([])
  })

  it('saves the base URL when the field is left and the model on Enter, each alone, and is on once both are set', async () => {
    fakeProvider()
    const { screen, patches } = await mountSettings()

    await baseUrl(screen).fill(` ${OLLAMA} `)
    await userEvent.keyboard('{Tab}')
    await expect.poll(() => sideOf(screen, 'Base URL')).toBe('Set here · Reset to unset')
    await expect.element(baseUrl(screen)).toHaveValue(OLLAMA)
    expect(rowOf(screen, 'Connection')).toBeUndefined()

    await model(screen).fill('llama3.1')
    await userEvent.keyboard('{Enter}')

    await expect.element(testButton(screen)).toBeVisible()
    expect(patches).toEqual([{ assistantBaseUrl: OLLAMA }, { assistantModel: 'llama3.1' }])
    expect(underSection(screen)[0]).toBe('The Assistant is on: a base URL and a model are set.')
  })

  it('gives the Assistant its entry in the navigation once it is on, without a reload', async () => {
    fakeProvider()
    const { screen } = await mountSettings(buildInstanceSettings({ assistantBaseUrl: setHere(OLLAMA) }))
    const entry = screen.getByRole('banner').getByRole('link', { name: 'Assistant' })
    expect(entry.query()).toBeNull()
    api.use(http.get(apiUrl('instance'), () => HttpResponse.json(buildInstanceFacts({ assistantEnabled: true }))))

    await model(screen).fill('llama3.1')
    await userEvent.keyboard('{Enter}')

    await expect.element(entry).toHaveAttribute('href', '/assistant')
  })

  it('reads values from the environment, overrides one that is typed over and resets it to the fallback', async () => {
    fakeProvider()
    const { screen, patches } = await mountSettings(FROM_ENVIRONMENT)

    await expect.element(model(screen)).toHaveValue('anthropic/claude-sonnet-4.5')
    expect(sideOf(screen, 'Base URL')).toBe('From KUROSHIRO_ASSISTANT_BASE_URL')
    expect(sideOf(screen, 'Model')).toBe('From KUROSHIRO_ASSISTANT_MODEL')
    expect(sideOf(screen, 'API key')).toBe('From KUROSHIRO_ASSISTANT_API_KEY')

    await model(screen).fill('openai/gpt-5')
    await userEvent.keyboard('{Enter}')
    await expect.poll(() => sideOf(screen, 'Model')).toBe('Set here · Reset to anthropic/claude-sonnet-4.5')

    await screen.getByRole('button', { name: 'Reset to anthropic/claude-sonnet-4.5' }).click()

    await expect.poll(() => sideOf(screen, 'Model')).toBe('From KUROSHIRO_ASSISTANT_MODEL')
    expect(patches).toEqual([{ assistantModel: 'openai/gpt-5' }, { assistantModel: null }])
    await expect.element(model(screen)).toHaveValue('anthropic/claude-sonnet-4.5')
    await expect.element(model(screen)).toHaveFocus()
  })

  it('clears an override when its field is emptied, and sends nothing for a field emptied over its fallback', async () => {
    fakeProvider()
    const { screen, patches } = await mountSettings(buildInstanceSettings({ ...FROM_ENVIRONMENT, assistantModel: { ...fromEnvironment('llama3.1'), override: 'qwen3', value: 'qwen3' } }))

    await model(screen).fill('')
    await userEvent.keyboard('{Tab}')

    await expect.poll(() => sideOf(screen, 'Model')).toBe('From KUROSHIRO_ASSISTANT_MODEL')
    await expect.element(model(screen)).toHaveValue('llama3.1')

    await baseUrl(screen).fill('')
    await userEvent.keyboard('{Tab}')

    await expect.element(baseUrl(screen)).toHaveValue('https://openrouter.ai/api/v1')
    expect(patches).toEqual([{ assistantModel: null }])
  })

  it('never shows a stored API key: it says one is set and takes a new one', async () => {
    fakeProvider()
    const { screen, patches } = await mountSettings(ON_WITH_KEY)

    await expect.element(screen.getByText('A value is stored and is not shown.')).toBeInTheDocument()
    expect(noteOf(screen, 'API key')).toBe('A key is set. It is never shown again; a new one takes its place.')
    expect(section(screen).element().querySelector('input[type="password"]')).toBeNull()
    expect(section(screen).element().innerHTML).not.toContain(CONFIGURATION_REDACTION_SENTINEL)

    await screen.getByRole('button', { name: 'Replace API key' }).click()
    await apiKey(screen).fill('sk-new-key')
    await userEvent.keyboard('{Tab}')

    await expect.poll(() => patches).toEqual([{ assistantApiKey: 'sk-new-key' }])
    await expect.element(screen.getByRole('button', { name: 'Replace API key' })).toBeVisible()
    expect(section(screen).element().innerHTML).not.toContain('sk-new-key')
  })

  it('takes a first API key once, on Enter and the blur after it, and removes one with "Reset"', async () => {
    fakeProvider()
    const { screen, patches } = await mountSettings(ON)

    expect(noteOf(screen, 'API key')).toBe('Sent to the provider with every request. A server that asks for none needs none.')
    await apiKey(screen).fill('sk-first')
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard('{Tab}')

    await expect.poll(() => sideOf(screen, 'API key')).toBe('Set here · Reset to unset')
    expect(patches).toEqual([{ assistantApiKey: 'sk-first' }])

    await screen.getByRole('button', { name: 'Reset to unset' }).last().click()

    await expect.poll(() => sideOf(screen, 'API key')).toBe('Not set')
    expect(patches).toEqual([{ assistantApiKey: 'sk-first' }, { assistantApiKey: null }])
    await expect.element(apiKey(screen)).toHaveFocus()
  })

  it('gives the focus to "Replace" when a first key saved with Enter takes the field away', async () => {
    fakeProvider()
    const { screen, patches } = await mountSettings(ON)

    await apiKey(screen).fill('sk-first')
    await userEvent.keyboard('{Enter}')

    await expect.element(screen.getByRole('button', { name: 'Replace API key' })).toHaveFocus()
    expect(patches).toEqual([{ assistantApiKey: 'sk-first' }])
  })

  it('names the environment\'s key as what "Reset" goes back to once a key is set over it', async () => {
    fakeProvider()
    const { screen, patches } = await mountSettings(FROM_ENVIRONMENT)

    await screen.getByRole('button', { name: 'Replace API key' }).click()
    await apiKey(screen).fill('sk-over-the-environment')
    await userEvent.keyboard('{Tab}')

    await expect.poll(() => sideOf(screen, 'API key')).toBe('Set here · Reset to the environment\'s key')
    expect(patches).toEqual([{ assistantApiKey: 'sk-over-the-environment' }])
  })

  it('does not save the fallback as an override when the field is left while its reset is still being saved', async () => {
    fakeProvider()
    const saved = held()
    const { screen, patches } = await mountSettings(buildInstanceSettings({ ...FROM_ENVIRONMENT, assistantModel: { ...fromEnvironment('llama3.1'), override: 'qwen3', value: 'qwen3' } }), saved.promise)

    await model(screen).fill('')
    await userEvent.keyboard('{Enter}')
    await expect.element(model(screen)).toHaveValue('llama3.1')
    await userEvent.keyboard('{Tab}')
    saved.release()

    await expect.poll(() => sideOf(screen, 'Model')).toBe('From KUROSHIRO_ASSISTANT_MODEL')
    expect(patches).toEqual([{ assistantModel: null }])
  })

  it('drops the result of a test whose values were saved over while it ran', async () => {
    fakeProvider()
    const answered = held()
    const { screen } = await mountSettings(ON)
    api.use(http.post(apiUrl('assistant/test'), async () => {
      await answered.promise
      return HttpResponse.json({ result: 'refused', message: 'model "llama3.1" not found' })
    }))

    await testButton(screen).click()
    await expect.poll(() => connection(screen)).toBe('Testing, up to a minute')
    await model(screen).fill('qwen3')
    await userEvent.keyboard('{Enter}')
    await expect.poll(() => sideOf(screen, 'Model')).toBe('Set here · Reset to unset')
    answered.release()

    await expect.poll(() => connection(screen)).toBe('')
    expect(noteOf(screen, 'Connection')).toBe('Sends one small chat request to the saved model with a tool offered.')
  })

  it('offers the provider\'s models as suggestions that do not restrict what is typed', async () => {
    fakeProvider({ models: ['llama3.1', 'qwen3'] })
    const { screen, patches } = await mountSettings(ON)

    await expect.poll(() => offered(screen)).toEqual(['llama3.1', 'qwen3'])

    await model(screen).fill('a-model-the-list-does-not-have')
    await userEvent.keyboard('{Enter}')

    await expect.poll(() => patches).toEqual([{ assistantModel: 'a-model-the-list-does-not-have' }])
  })

  it('is a plain field when the provider has no list, and when asking for one fails', async () => {
    fakeProvider({ models: [] })
    const { screen } = await mountSettings(ON)
    await expect.element(model(screen)).toHaveValue('llama3.1')
    expect(model(screen).element().hasAttribute('list')).toBe(false)

    api.use(http.get(apiUrl('assistant/models'), () => apiErrorResponse({ statusCode: 404, code: 'not-found' })))
    await baseUrl(screen).fill('http://lmstudio:1234/v1')
    await userEvent.keyboard('{Tab}')

    await expect.poll(() => sideOf(screen, 'Base URL')).toBe('Set here · Reset to unset')
    expect(model(screen).element().hasAttribute('list')).toBe(false)
    expect(section(screen).element().querySelector('datalist')).toBeNull()
  })

  it('asks for the models again once the base URL or the key was saved, before there is a model', async () => {
    const asked = fakeProvider({ models: ['llama3.1'] })
    const { screen } = await mountSettings()

    await baseUrl(screen).fill(OLLAMA)
    await userEvent.keyboard('{Tab}')

    await expect.poll(() => offered(screen)).toEqual(['llama3.1'])
    expect(asked).toEqual(['models'])

    await apiKey(screen).fill('sk-first')
    await userEvent.keyboard('{Enter}')

    await expect.poll(() => asked).toEqual(['models', 'models'])
  })

  it.for([
    [{ result: 'works' }, 'It works. llama3.1 answered and accepts tools.', 'Sends one small chat request to the saved model with a tool offered.'],
    [{ result: 'refused', message: 'model "llama3.1" not found, try pulling it first' }, 'The provider refused', 'model "llama3.1" not found, try pulling it first'],
    [{ result: 'noTools' }, 'llama3.1 answered but rejects tools, so the Assistant cannot use it.', 'Sends one small chat request to the saved model with a tool offered.'],
  ] as const)('tests the connection and says %o', async ([test, line, note]) => {
    const asked = fakeProvider({ test })
    const { screen } = await mountSettings(ON)

    await testButton(screen).click()

    await expect.poll(() => connection(screen)).toBe(line)
    expect(noteOf(screen, 'Connection')).toBe(note)
    expect(asked.filter(call => call === 'test')).toEqual(['test'])
  })

  it('says a test that could not be asked was not run, and why', async () => {
    fakeProvider()
    const { screen } = await mountSettings(ON)
    api.use(http.post(apiUrl('assistant/test'), () => apiErrorResponse({ statusCode: 500, code: 'internal' })))

    await testButton(screen).click()

    await expect.poll(() => connection(screen)).toBe('Not tested')
    expect(noteOf(screen, 'Connection')).toBe('Something went wrong on the server.')
  })

  it('tests what was just entered: the test waits for the save the click started, and a later save takes the result away', async () => {
    const asked = fakeProvider()
    const saved = held()
    const { screen, patches } = await mountSettings(ON, saved.promise)

    await model(screen).fill('qwen3')
    await testButton(screen).click()

    await expect.poll(() => connection(screen)).toBe('Testing, up to a minute')
    await expect.poll(() => patches).toEqual([{ assistantModel: 'qwen3' }])
    expect(asked).not.toContain('test')

    saved.release()

    await expect.poll(() => connection(screen)).toBe('It works. qwen3 answered and accepts tools.')

    await model(screen).fill('llama3.1')
    await userEvent.keyboard('{Enter}')

    await expect.poll(() => connection(screen)).toBe('')
  })

  it('says why a value was not saved, keeps what was entered and saves on "Try again"', async () => {
    fakeProvider()
    const { screen, patches } = await mountSettings()
    api.use(http.patch(apiUrl('settings'), () => apiErrorResponse({ statusCode: 500, code: 'internal' }), { once: true }))

    await baseUrl(screen).fill(OLLAMA)
    await userEvent.keyboard('{Tab}')

    await expect.poll(() => stateOf(screen, 'Base URL')).toBe('Not saved. Something went wrong on the server.')
    await expect.element(baseUrl(screen)).toHaveValue(OLLAMA)
    expect(sideOf(screen, 'Base URL')).toBe('Not set')

    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect.poll(() => sideOf(screen, 'Base URL')).toBe('Set here · Reset to unset')
    expect(patches).toEqual([{ assistantBaseUrl: OLLAMA }])
  })

  it.for([
    ['off', buildInstanceSettings(), undefined],
    ['on with a key and a refused test', ON_WITH_KEY, { result: 'refused', message: 'Incorrect API key provided: sk-****. You can find your API key at https://platform.openai.com/account/api-keys.' }],
    ['set from the environment and overridden', buildInstanceSettings({ ...FROM_ENVIRONMENT, assistantBaseUrl: { ...FROM_ENVIRONMENT.assistantBaseUrl, override: OLLAMA, value: OLLAMA } }), { result: 'works' }],
  ] as const)('is accessible and does not overflow while %s', async ([, settings, test]) => {
    fakeProvider({ models: ['llama3.1', 'qwen3'], test })
    const { screen } = await mountSettings(settings)
    if (test) {
      await testButton(screen).click()
      await expect.poll(() => connection(screen)).not.toBe('')
    }

    await expectAccessible()
    await expectNoHorizontalOverflow()
  })
})
