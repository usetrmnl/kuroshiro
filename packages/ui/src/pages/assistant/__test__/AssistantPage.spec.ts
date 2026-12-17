import type { AssistantScreen } from './assistantHarness'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { expectAccessible } from '@/testing/a11y'
import { api, apiErrorResponse, apiUrl } from '@/testing/api/server'
import { fakeShellReads, mountApp } from '@/testing/app'
import { buildInstanceFacts } from '@/testing/fixtures/instance'
import { withCoarsePointer } from '@/testing/media'
import { expectNoHorizontalOverflow } from '@/testing/overflow'
import { resetViewport, resizeTo } from '@/testing/viewport'
import { EXAMPLE_PROMPTS } from '../assistantWording'
import { afterSteps, announced, ask, called, calling, ended, fakeAssistant, input, mountAssistant, reasoned, refused, RENDERED, said, spoken, toolCalls, turnEnded } from './assistantHarness'

const WEATHER = { id: 'weather', name: 'Morning weather' }

function mainLinks(screen: Awaited<ReturnType<typeof mountApp>>) {
  return [...screen.getByRole('banner').getByRole('navigation', { name: 'Main' }).element().querySelectorAll('a')].map(link => link.textContent?.trim())
}

const conversation = (screen: Awaited<ReturnType<typeof mountApp>>) => screen.getByRole('region', { name: 'Conversation' })

const closingNote = (screen: Awaited<ReturnType<typeof mountApp>>) => conversation(screen).getByRole('status').last()

describe('the Assistant page', () => {
  describe('while the Assistant is off', () => {
    it('has no entry in the navigation', async () => {
      fakeShellReads()
      const screen = await mountApp({ at: '/assistant' })
      await expect.element(screen.getByRole('heading', { name: 'The Assistant is off' })).toBeVisible()

      await expect.poll(() => mainLinks(screen)).toEqual(['Kitchen', 'Connect a Device', 'Plugins', 'Instance'])
    })

    it('says so at its address and leads to where it is set up', async () => {
      fakeShellReads()
      const screen = await mountApp({ at: '/assistant' })

      await expect.element(screen.getByText('It is on once a base URL and a model are set for its provider.')).toBeVisible()
      await expect.element(screen.getByRole('link', { name: 'Set up the Assistant' })).toHaveAttribute('href', '/instance/settings#assistant')
      expect(screen.getByRole('textbox', { name: 'Message to the Assistant' }).query()).toBeNull()
      expect(screen.getByRole('button', { name: 'New conversation' }).query()).toBeNull()
    })
  })

  it('has its entry between Plugins and Instance while the Assistant is on, current on its page', async () => {
    fakeAssistant()
    const screen = await mountAssistant()

    await expect.poll(() => mainLinks(screen)).toEqual(['Kitchen', 'Connect a Device', 'Plugins', 'Assistant', 'Instance'])
    await expect.element(screen.getByRole('banner').getByRole('link', { name: 'Assistant' })).toHaveAttribute('aria-current', 'page')
    expect(document.title).toBe('Assistant · Kuroshiro')
  })

  describe('an empty conversation', () => {
    it('says what the Assistant can do and that it saves without asking', async () => {
      fakeAssistant()
      const screen = await mountAssistant()

      await expect.element(screen.getByText(/^It lists and reads your Plugins, creates and changes them/)).toBeVisible()
      await expect.element(screen.getByText('A change it makes to a Plugin is saved at once, without asking, and there is no undo.')).toBeVisible()
    })

    it('fills the input with an example prompt and sends nothing', async () => {
      const faked = fakeAssistant()
      const screen = await mountAssistant()

      await screen.getByRole('button', { name: EXAMPLE_PROMPTS[0] }).click()

      await expect.element(input(screen)).toHaveValue(EXAMPLE_PROMPTS[0])
      await expect.element(input(screen)).toHaveFocus()
      expect(faked.turns).toEqual([])
    })

    it('sends nothing for an empty message', async () => {
      const faked = fakeAssistant()
      const screen = await mountAssistant()

      await input(screen).fill('   ')
      await screen.getByRole('button', { name: 'Send' }).click()

      await expect.element(input(screen)).toHaveFocus()
      expect(faked.turns).toEqual([])
    })
  })

  describe('a turn', () => {
    it('sends the message and shows the reply as it streams in', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()

      await ask(screen, 'What do my Plugins show?')
      await expect.element(screen.getByRole('status').filter({ hasText: 'The Assistant is working' })).toBeVisible()
      await expect.element(input(screen)).toHaveValue('')
      expect(spoken(screen)).toEqual(['You What do my Plugins show?'])

      await turn.say([{ type: 'text-start', id: 'reply' }, { type: 'text-delta', id: 'reply', delta: 'You have ' }])
      await expect.poll(() => spoken(screen)).toEqual(['You What do my Plugins show?', 'Assistant You have'])
      await expect.element(screen.getByRole('button', { name: 'Stop' })).toBeVisible()

      await turn.say([{ type: 'text-delta', id: 'reply', delta: 'two Plugins.' }, { type: 'text-end', id: 'reply' }])
      await turn.finish()
      await expect.poll(() => spoken(screen)).toEqual(['You What do my Plugins show?', 'Assistant You have two Plugins.'])
      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      expect(screen.getByText('The Assistant is working').query()).toBeNull()
    })

    it('sends on Enter and starts a new line on Shift and Enter', async () => {
      const faked = fakeAssistant()
      const screen = await mountAssistant()

      await input(screen).click()
      await userEvent.keyboard('Two{Shift>}{Enter}{/Shift}lines{Enter}')

      await expect.poll(() => spoken(screen)).toEqual(['You Two lines', 'Assistant Done.'])
      expect(faked.turns[0]!.map(message => message.parts)).toEqual([[{ type: 'text', text: 'Two\nlines' }]])
    })

    it('keeps Enter a new line, hides the hint and sends only on Send under a coarse pointer', async () => {
      const faked = fakeAssistant()
      const screen = await mountAssistant()

      await withCoarsePointer(async () => {
        await input(screen).click()
        await userEvent.keyboard('first line{Enter}second')

        expect(faked.turns).toHaveLength(0)
        await expect.element(input(screen)).toHaveValue('first line\nsecond')
        expect(screen.getByText('Enter sends, Shift and Enter starts a new line.').query()).toBeNull()
        expect(input(screen).element().getAttribute('enterkeyhint')).toBe('enter')

        await screen.getByRole('button', { name: 'Send' }).click()
        await expect.poll(() => spoken(screen)).toEqual(['You first line second', 'Assistant Done.'])
        expect(faked.turns[0]!.map(message => message.parts)).toEqual([[{ type: 'text', text: 'first line\nsecond' }]])
      })
    })

    it('sends the whole conversation with each turn', async () => {
      const faked = fakeAssistant([said('Two.')], [said('Calendar and Weather.')])
      const screen = await mountAssistant()

      await ask(screen, 'How many Plugins do I have?')
      await expect.element(screen.getByText('Two.')).toBeVisible()
      await ask(screen, 'Which?')
      await expect.element(screen.getByText('Calendar and Weather.')).toBeVisible()

      expect(faked.turns[1]!.map(message => message.role)).toEqual(['user', 'assistant', 'user'])
    })

    it('ends a running turn on Stop and keeps what had arrived', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Write a long Template.')
      await turn.say([{ type: 'text-start', id: 'reply' }, { type: 'text-delta', id: 'reply', delta: 'First, ' }], calling('call-1', 'render-plugin', { id: 'weather' }))
      await expect.poll(() => toolCalls(screen)).toEqual([{ line: 'Rendering this Plugin', opens: '/plugins/weather' }])

      await screen.getByRole('button', { name: 'Stop' }).click()

      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      await expect.poll(() => spoken(screen)[1]).toBe('Assistant First, Stopped while rendering this Plugin')
      expect(screen.getByText('The Assistant is working').query()).toBeNull()
      expect(screen.getByRole('alert').query()).toBeNull()
    })
  })

  describe('the focus', () => {
    it('is in the input after "Send"', async () => {
      fakeAssistant()
      const screen = await mountAssistant()

      await ask(screen, 'Hello')

      await expect.element(screen.getByText('Done.')).toBeVisible()
      await expect.element(input(screen)).toHaveFocus()
    })

    it('is in the input after "Stop", by mouse and by keyboard', async () => {
      const faked = fakeAssistant()
      faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await screen.getByRole('button', { name: 'Stop' }).click()

      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      await expect.element(input(screen)).toHaveFocus()

      faked.hold()
      await ask(screen, 'Hello again')
      await expect.element(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
      await userEvent.keyboard('{Tab}{Enter}')

      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      await expect.element(input(screen)).toHaveFocus()
    })

    it('moves to the input when a turn ends while "Stop" has it', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
      await userEvent.keyboard('{Tab}')
      await expect.element(screen.getByRole('button', { name: 'Stop' })).toHaveFocus()

      await turn.finish()

      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      await expect.element(input(screen)).toHaveFocus()
    })

    it('stays where the admin put it when a turn ends', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
      screen.getByRole('button', { name: 'New conversation' }).element().focus()

      await turn.finish()

      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      await expect.element(screen.getByRole('button', { name: 'New conversation' })).toHaveFocus()
    })
  })

  describe('how a turn ended, for a screen reader', () => {
    it('says nothing before a turn and while one runs', async () => {
      const faked = fakeAssistant()
      faked.hold()
      const screen = await mountAssistant()
      expect(announced(screen)).toBe('')

      await ask(screen, 'Hello')

      await expect.element(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
      expect(announced(screen)).toBe('')
    })

    it('says that the Assistant answered, in a status region that holds none of the reply', async () => {
      fakeAssistant([said('Two Plugins.')])
      const screen = await mountAssistant()
      const region = turnEnded(screen)

      await ask(screen, 'How many Plugins do I have?')

      await expect.element(screen.getByRole('status').filter({ hasText: 'The Assistant answered.' })).toBeInTheDocument()
      await expect.element(screen.getByText('Two Plugins.')).toBeVisible()
      expect(screen.getByRole('status').filter({ hasText: 'The Assistant answered.' }).element()).toBe(region)
      expect(announced(screen)).toBe('The Assistant answered.')
      expect(screen.getByText('Two Plugins.').element().closest('[role=status], [aria-live]')).toBeNull()
    })

    it('says that the turn was stopped', async () => {
      const faked = fakeAssistant()
      faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await screen.getByRole('button', { name: 'Stop' }).click()

      await expect.poll(() => announced(screen)).toBe('The Assistant was stopped.')
    })

    it('says that the turn failed', async () => {
      fakeAssistant([said('Let me look.'), [{ type: 'error', errorText: 'Rate limit reached.' }]])
      const screen = await mountAssistant()

      await ask(screen, 'Hello')

      await expect.poll(() => announced(screen)).toBe('The Assistant did not answer.')
    })

    it('says that the turn failed when the server does not answer', async () => {
      fakeShellReads({ instance: buildInstanceFacts({ assistantEnabled: true }) })
      const screen = await mountAssistant()

      await ask(screen, 'Hello')

      await expect.poll(() => announced(screen)).toBe('The Assistant did not answer.')
    })

    it('leaves a turn that ended without a reply to its closing note, and says that a broken-off answer failed', async () => {
      const faked = fakeAssistant([])
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(screen.getByText('It ended its turn without a reply. Send a message to ask again.')).toBeVisible()
      expect(announced(screen)).toBe('')

      const turn = faked.hold()
      await ask(screen, 'Hello again')
      await turn.say(said('Half an '))
      await turn.cutShort()

      await expect.poll(() => announced(screen)).toBe('The Assistant did not answer.')
    })

    it('says it again for the next turn', async () => {
      const faked = fakeAssistant()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.poll(() => announced(screen)).toBe('The Assistant answered.')

      const turn = faked.hold()
      await ask(screen, 'Hello again')
      await expect.poll(() => announced(screen)).toBe('')
      await turn.say(said('Here again.'))
      await turn.finish()

      await expect.poll(() => announced(screen)).toBe('The Assistant answered.')
    })

    it('says nothing when "New conversation" ends a running turn', async () => {
      const faked = fakeAssistant()
      faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
      const said: string[] = []
      const listener = new MutationObserver(() => said.push(announced(screen)))
      listener.observe(turnEnded(screen), { childList: true, characterData: true, subtree: true })

      await screen.getByRole('button', { name: 'New conversation' }).click()

      await expect.element(screen.getByRole('heading', { name: 'Try one of these' })).toBeVisible()
      listener.disconnect()
      expect(said.filter(Boolean)).toEqual([])
    })
  })

  describe('a reply', () => {
    it('renders Markdown', async () => {
      fakeAssistant([said('**Morning weather** has:\n\n- a `full` Template\n- one Data Source')])
      const screen = await mountAssistant()
      await ask(screen, 'What is in Morning weather?')

      await expect.element(screen.getByRole('listitem').filter({ hasText: 'one Data Source' })).toBeVisible()
      const reply = screen.getByRole('region', { name: 'Conversation' }).element().querySelector('.markdown')!
      expect(reply.querySelector('strong')?.textContent).toBe('Morning weather')
      expect(reply.querySelector('code')?.textContent).toBe('full')
    })

    it('renders none of the HTML a model writes that could act or fetch', async () => {
      fakeAssistant([said('Here: <img src="https://example.com/leak.png" onerror="window.leaked = true"> <script>window.leaked = true</script> [a link](https://example.com)')])
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await expect.element(screen.getByRole('link', { name: 'a link' })).toHaveAttribute('rel', 'noopener noreferrer')
      const reply = screen.getByRole('region', { name: 'Conversation' }).element().querySelector('.markdown')!
      expect(reply.querySelector('img, script')).toBeNull()
      expect('leaked' in window).toBe(false)
    })

    it('shows what the admin wrote as written, not as Markdown', async () => {
      fakeAssistant()
      const screen = await mountAssistant()
      await ask(screen, 'Use **bold** and <b>tags</b>')

      await expect.element(screen.getByText('Use **bold** and <b>tags</b>')).toBeVisible()
      await expect.element(screen.getByText('Done.')).toBeVisible()
    })
  })

  describe('a tool call', () => {
    it('is told in the conversation with a link to the Plugin it touched', async () => {
      fakeAssistant([
        called('call-1', 'list-plugins', {}, [WEATHER]),
        called('call-2', 'create-plugin', { kind: 'Poll', name: 'Train departures' }, { id: 'trains', name: 'Train departures' }),
        called('call-3', 'update-plugin', { id: 'trains', templates: [] }, { id: 'trains', name: 'Train departures' }),
        called('call-4', 'preview-plugin-data', { id: 'weather' }, { context: {} }),
        said('Created **Train departures**.'),
      ])
      const screen = await mountAssistant()
      await ask(screen, 'Make a Plugin for my trains.')
      await expect.element(screen.getByText('Created Train departures.')).toBeVisible()

      expect(toolCalls(screen)).toEqual([
        { line: 'Listed the Plugins' },
        { line: 'Created Train departures', opens: '/plugins/trains' },
        { line: 'Changed Train departures', opens: '/plugins/trains' },
        { line: 'Read the data of Morning weather', opens: '/plugins/weather' },
      ])
    })

    it('shows the PNG of a render', async () => {
      fakeAssistant([called('call-1', 'get-plugin', { id: 'weather' }, WEATHER), called('call-2', 'render-plugin', { id: 'weather' }, RENDERED), said('It rendered.')])
      const screen = await mountAssistant()
      await ask(screen, 'Render Morning weather.')

      const image = screen.getByRole('img', { name: 'Morning weather as rendered' })
      await expect.element(image).toBeVisible()
      expect(image.element().getAttribute('src')).toMatch(/^data:image\/svg\+xml;base64,/)
      await expect.poll(() => (image.element() as HTMLImageElement).naturalWidth).toBe(800)
      await expect.element(screen.getByRole('link', { name: 'Morning weather' }).last()).toHaveAttribute('href', '/plugins/weather')
    })

    it('posts the next turn without the image of a render, and goes on showing it', async () => {
      const faked = fakeAssistant([called('call-1', 'get-plugin', { id: 'weather' }, WEATHER), called('call-2', 'render-plugin', { id: 'weather' }, RENDERED), said('It rendered.')])
      const screen = await mountAssistant()
      await ask(screen, 'Render Morning weather.')
      await expect.element(screen.getByText('It rendered.')).toBeVisible()

      await ask(screen, 'Thanks.')
      await expect.element(screen.getByText('Done.')).toBeVisible()

      expect(JSON.stringify(faked.turns[1])).not.toContain(RENDERED.image)
      expect(faked.turns[1]!.flatMap(message => message.parts).flatMap(part => 'output' in part ? [part.output] : [])).toEqual([WEATHER, { render: 'image' }])
      const image = screen.getByRole('img', { name: 'Morning weather as rendered' })
      await expect.element(image).toBeVisible()
      await expect.poll(() => (image.element() as HTMLImageElement).naturalWidth).toBe(800)
    })

    it('tells a Liquid error and a refusal in their own words', async () => {
      fakeAssistant([
        called('call-1', 'render-plugin', { id: 'weather' }, { render: 'liquid-error', text: 'tag "iff" not found, line 3' }),
        refused('call-2', 'update-plugin', { id: 'weather' }, '{ "code": "validation" }'),
        said('Two things went wrong.'),
      ])
      const screen = await mountAssistant()
      await ask(screen, 'Fix Morning weather.')

      await expect.element(screen.getByText('Two things went wrong.')).toBeVisible()
      expect(toolCalls(screen)).toEqual([
        { line: 'Could not render this Plugin', opens: '/plugins/weather', why: 'tag "iff" not found, line 3' },
        { line: 'Could not change this Plugin', opens: '/plugins/weather', why: '{ "code": "validation" }' },
      ])
    })
  })

  describe('"New conversation"', () => {
    it('starts over', async () => {
      const faked = fakeAssistant()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(screen.getByText('Done.')).toBeVisible()

      await screen.getByRole('button', { name: 'New conversation' }).click()

      await expect.element(screen.getByRole('heading', { name: 'Try one of these' })).toBeVisible()
      expect(spoken(screen)).toEqual([])
      await expect.element(input(screen)).toHaveFocus()

      await ask(screen, 'Hello again')
      await expect.poll(() => spoken(screen)).toEqual(['You Hello again', 'Assistant Done.'])
      expect(faked.turns[1]).toHaveLength(1)
    })

    it('ends a running turn', async () => {
      const faked = fakeAssistant()
      faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(screen.getByRole('button', { name: 'Stop' })).toBeVisible()

      await screen.getByRole('button', { name: 'New conversation' }).click()

      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      expect(spoken(screen)).toEqual([])
    })
  })

  it('keeps the conversation through a visit to another page and back', async () => {
    fakeAssistant()
    const screen = await mountAssistant()
    await ask(screen, 'Hello')
    await expect.element(screen.getByText('Done.')).toBeVisible()

    await screen.router.push('/nowhere')
    await expect.element(screen.getByRole('heading', { level: 1 })).not.toHaveTextContent('Assistant')
    await screen.router.push('/assistant')

    await expect.poll(() => spoken(screen)).toEqual(['You Hello', 'Assistant Done.'])
  })

  it('keeps a message that was typed and not sent through a visit to another page and back', async () => {
    fakeAssistant()
    const screen = await mountAssistant()
    await input(screen).fill('Make the title of Morning weather smaller')

    await screen.router.push('/nowhere')
    await expect.element(screen.getByRole('heading', { level: 1 })).not.toHaveTextContent('Assistant')
    await screen.router.push('/assistant')

    await expect.element(input(screen)).toHaveValue('Make the title of Morning weather smaller')
  })

  it('goes on with a turn while the admin is on another page', async () => {
    const faked = fakeAssistant()
    const turn = faked.hold()
    const screen = await mountAssistant()
    await ask(screen, 'Hello')
    await expect.element(screen.getByRole('button', { name: 'Stop' })).toBeVisible()

    await screen.router.push('/nowhere')
    await turn.say(said('Still here.'))
    await turn.finish()
    await screen.router.push('/assistant')

    await expect.poll(() => spoken(screen)).toEqual(['You Hello', 'Assistant Still here.'])
  })

  describe('a turn that fails', () => {
    it('shows a provider error in the provider\'s own words, under what had arrived', async () => {
      fakeAssistant([said('Let me look.'), [{ type: 'error', errorText: 'Incorrect API key provided: sk-…1234.' }]])
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. Incorrect API key provided: sk-…1234.')
      expect(spoken(screen)).toEqual(['You Hello', 'Assistant Let me look.'])
      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
    })

    it('asks again on "Try again"', async () => {
      const faked = fakeAssistant([[{ type: 'error', errorText: 'Rate limit reached.' }]], [said('Here I am.')])
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. Rate limit reached.')

      await screen.getByRole('button', { name: 'Try again' }).click()

      await expect.poll(() => spoken(screen)).toEqual(['You Hello', 'Assistant Here I am.'])
      await expect.element(input(screen)).toHaveFocus()
      expect(screen.getByRole('alert').query()).toBeNull()
      expect(faked.turns[1]!.map(message => message.role)).toEqual(['user'])
    })

    it('offers no "Try again" once the turn has made a tool call, which asking again would make a second time', async () => {
      fakeAssistant([called('call-1', 'create-plugin', { kind: 'Poll', name: 'Morning weather' }, WEATHER), [{ type: 'error', errorText: 'Rate limit reached.' }]])
      const screen = await mountAssistant()
      await ask(screen, 'Make a Plugin.')

      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. Rate limit reached.')
      expect(toolCalls(screen)).toEqual([{ line: 'Created Morning weather', opens: '/plugins/weather' }])
      expect(screen.getByRole('button', { name: 'Try again' }).query()).toBeNull()
    })

    it('goes on with the next message after a turn that was stopped inside a tool call', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Render it.')
      await turn.say(calling('call-1', 'render-plugin', { id: 'weather' }))
      await expect.poll(() => toolCalls(screen)).toHaveLength(1)
      await screen.getByRole('button', { name: 'Stop' }).click()

      await ask(screen, 'Never mind.')

      await expect.poll(() => spoken(screen).at(-1)).toBe('Assistant Done.')
      expect(faked.turns[1]!.map(message => message.role)).toEqual(['user', 'assistant', 'user'])
    })

    it('says that the server is not answering when the request fails', async () => {
      fakeShellReads({ instance: buildInstanceFacts({ assistantEnabled: true }) })
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. Kuroshiro\'s server is not answering.')
      expect(spoken(screen)).toEqual(['You Hello'])
    })

    it('words a refusal of the API as the client words it', async () => {
      fakeAssistant()
      api.use(http.post(apiUrl('assistant/chat'), () => apiErrorResponse({ statusCode: 500, code: 'internal' })))
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. Something went wrong on the server.')
    })

    it('says that the server is not answering when a 200 is not the stream, as a proxy\'s sign-in page is', async () => {
      fakeAssistant()
      api.use(http.post(apiUrl('assistant/chat'), () => HttpResponse.html('<!doctype html><title>Sign in</title>')))
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. Kuroshiro\'s server is not answering.')
      await expect.element(conversation(screen).getByRole('button', { name: 'Try again' })).toBeVisible()
    })

    it('says that the server is not answering when the connection breaks under the answer', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await turn.say(said('Let me'))
      await expect.poll(() => spoken(screen)).toEqual(['You Hello', 'Assistant Let me'])

      await turn.breakConnection()

      await expect.poll(() => screen.getByRole('alert').query()?.textContent).toBe('The Assistant did not answer. Kuroshiro\'s server is not answering.')
      expect(spoken(screen)).toEqual(['You Hello', 'Assistant Let me'])
    })

    it('is a failure, not a stop, when the answer ends before it was finished', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Render it.')
      await turn.say(said('Rendering.'), calling('call-1', 'render-plugin', { id: 'weather' }))
      await expect.poll(() => toolCalls(screen)).toHaveLength(1)

      await turn.cutShort()

      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. The answer broke off before it was finished.')
      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      expect(screen.getByText('The Assistant is working').query()).toBeNull()
      expect(conversation(screen).getByRole('button', { name: 'Try again' }).query()).toBeNull()
    })

    it('asks again for an answer that ended before it was finished', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await turn.say(said('Let me'))
      await turn.cutShort()
      await expect.element(screen.getByRole('alert')).toBeVisible()

      await conversation(screen).getByRole('button', { name: 'Try again' }).click()

      await expect.poll(() => spoken(screen)).toEqual(['You Hello', 'Assistant Done.'])
      expect(screen.getByRole('alert').query()).toBeNull()
    })

    it('takes the failure back with the next message', async () => {
      const faked = fakeAssistant()
      const turn = faked.hold()
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await turn.cutShort()
      await expect.element(screen.getByRole('alert')).toBeVisible()

      await ask(screen, 'Hello?')

      await expect.poll(() => spoken(screen)).toEqual(['You Hello', 'You Hello?', 'Assistant Done.'])
      expect(screen.getByRole('alert').query()).toBeNull()
    })

    it('turns to "The Assistant is off" when the Assistant was turned off meanwhile', async () => {
      fakeAssistant()
      const screen = await mountAssistant()
      fakeShellReads()
      api.use(http.post(apiUrl('assistant/chat'), () => apiErrorResponse({ statusCode: 404, code: 'not-found' })))

      await ask(screen, 'Hello')

      await expect.element(screen.getByRole('heading', { name: 'The Assistant is off' })).toBeVisible()
      expect(input(screen).query()).toBeNull()
      await expect.poll(() => mainLinks(screen)).toEqual(['Kitchen', 'Connect a Device', 'Plugins', 'Instance'])
    })

    it('says that the Assistant has been turned off where the Instance facts still say it is on', async () => {
      fakeAssistant()
      api.use(http.post(apiUrl('assistant/chat'), () => apiErrorResponse({ statusCode: 404, code: 'not-found' })))
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. The Assistant has been turned off.')
    })

    it('says that the conversation has grown too large and offers a new one, not to try again', async () => {
      fakeAssistant()
      api.use(http.post(apiUrl('assistant/chat'), () => apiErrorResponse({ statusCode: 413, code: 'payload-too-large' })))
      const screen = await mountAssistant()
      await ask(screen, 'Render it once more.')

      await expect.element(screen.getByRole('alert')).toHaveTextContent('The Assistant did not answer. The conversation has grown too large to send.')
      expect(conversation(screen).getByRole('button', { name: 'Try again' }).query()).toBeNull()

      await conversation(screen).getByRole('button', { name: 'New conversation' }).click()

      await expect.element(screen.getByRole('heading', { name: 'Try one of these' })).toBeVisible()
      expect(screen.getByRole('alert').query()).toBeNull()
      await expect.element(input(screen)).toHaveFocus()
    })
  })

  describe('a turn that ends without a reply', () => {
    it('says that it stopped at the step limit', async () => {
      fakeAssistant([afterSteps(19), called('call-1', 'get-plugin', { id: 'weather' }, WEATHER), ended('tool-calls')])
      const screen = await mountAssistant()
      await ask(screen, 'Keep improving Morning weather.')

      await expect.element(closingNote(screen)).toHaveTextContent('It stopped after 20 steps. Send a message to let it go on.')
      expect(toolCalls(screen)).toEqual([{ line: 'Read Morning weather', opens: '/plugins/weather' }])
      expect(screen.getByRole('alert').query()).toBeNull()
    })

    it('says so too for a provider that ends its last step on a tool call with "stop"', async () => {
      fakeAssistant([afterSteps(19), called('call-1', 'get-plugin', { id: 'weather' }, WEATHER)])
      const screen = await mountAssistant()
      await ask(screen, 'Keep improving Morning weather.')

      await expect.element(closingNote(screen)).toHaveTextContent('It stopped after 20 steps. Send a message to let it go on.')
    })

    it('says nothing of the step limit under a turn that replied in its last step, or ended on a tool call before it', async () => {
      fakeAssistant([afterSteps(19), said('All done.')], [called('call-1', 'get-plugin', { id: 'weather' }, WEATHER), ended('tool-calls')])
      const screen = await mountAssistant()
      await ask(screen, 'Keep improving Morning weather.')
      await expect.element(screen.getByText('All done.')).toBeVisible()
      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      expect(closingNote(screen).element().textContent).toBe('')

      await ask(screen, 'Read it once more.')
      await expect.poll(() => toolCalls(screen)).toHaveLength(1)
      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()

      expect(closingNote(screen).element().textContent).toBe('')
    })

    it('says so when the model answered nothing', async () => {
      fakeAssistant([])
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await expect.element(closingNote(screen)).toHaveTextContent('It ended its turn without a reply. Send a message to ask again.')
      expect(spoken(screen)).toEqual(['You Hello'])
      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
    })

    it('says so when the model only reasoned', async () => {
      fakeAssistant([reasoned('The admin greets me.')])
      const screen = await mountAssistant()
      await ask(screen, 'Hello')

      await expect.element(closingNote(screen)).toHaveTextContent('It ended its turn without a reply. Send a message to ask again.')
      expect(spoken(screen)).toEqual(['You Hello'])
    })

    it('says nothing under a turn that replied, or one the admin stopped', async () => {
      const faked = fakeAssistant([said('Hello.')])
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(screen.getByText('Hello.')).toBeVisible()
      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()
      expect(closingNote(screen).element().textContent).toBe('')

      faked.hold()
      await ask(screen, 'And now?')
      await screen.getByRole('button', { name: 'Stop' }).click()
      await expect.element(screen.getByRole('button', { name: 'Send' })).toBeVisible()

      expect(closingNote(screen).element().textContent).toBe('')
      expect(screen.getByRole('alert').query()).toBeNull()
    })

    it('takes its note back with the next message', async () => {
      fakeAssistant([])
      const screen = await mountAssistant()
      await ask(screen, 'Hello')
      await expect.element(closingNote(screen)).toHaveTextContent('It ended its turn without a reply. Send a message to ask again.')

      await ask(screen, 'Hello?')

      await expect.poll(() => spoken(screen).at(-1)).toBe('Assistant Done.')
      expect(closingNote(screen).element().textContent).toBe('')
    })
  })

  it('says that the Assistant could not be loaded when the Instance facts cannot be read', async () => {
    fakeShellReads()
    api.use(http.get(apiUrl('instance'), () => apiErrorResponse({ statusCode: 500, code: 'internal' })))
    const screen = await mountApp({ at: '/assistant' })

    await expect.element(screen.getByRole('alert').getByText('Could not load the Assistant.')).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Message to the Assistant' }).query()).toBeNull()
  })

  it('keeps the words of a table cell whole and scrolls a wide table inside itself', async () => {
    await resizeTo(390, 844)
    fakeAssistant([said('| Field | Type | Example | Address |\n|---|---|---|---|\n| `refreshInterval` | number | 15 | https://api.open-meteo.com/v1/forecast?latitude=48.2&longitude=16.4 |')])
    const screen = await mountAssistant()
    await ask(screen, 'Describe the fields.')
    await expect.element(screen.getByRole('table')).toBeVisible()

    const table = screen.getByRole('table').element() as HTMLElement
    expect(table.scrollWidth).toBeGreaterThan(table.clientWidth)
    for (const cell of table.querySelectorAll('th')) expect(cell.getBoundingClientRect().height).toBeLessThan(60)
    expect(getComputedStyle(table).overflowWrap).toBe('normal')
    await expectNoHorizontalOverflow()
    await resetViewport()
  })

  it('is accessible and does not scroll sideways, empty and with a conversation and its closing note', async () => {
    fakeAssistant([
      called('call-1', 'create-plugin', { kind: 'Poll', name: 'Morning weather' }, WEATHER),
      called('call-2', 'render-plugin', { id: 'weather' }, RENDERED),
      refused('call-3', 'update-plugin', { id: 'weather' }, '{ "statusCode": 400, "code": "validation", "fields": [{ "path": "templates.0.liquidMarkup", "message": "A Template needs markup." }] }'),
      said('Created **Morning weather**:\n\n1. a `full` Template\n2. one Data Source\n\n```liquid\n<div class="title title--large">{{ current.temperature_2m }} °C in a line that is long enough to scroll</div>\n```\n\n| Size | Template |\n|---|---|\n| full | yes |'),
      afterSteps(19),
      called('call-4', 'get-plugin', { id: 'weather' }, WEATHER),
    ])
    const screen = await mountAssistant()
    await expectAccessible()
    await expectNoHorizontalOverflow()

    await ask(screen, 'Create a Poll Plugin named "Morning weather" that fetches https://api.open-meteo.com/v1/forecast?latitude=48.2&longitude=16.4&current=temperature_2m and shows it.')
    await expect.element(screen.getByRole('img', { name: 'Morning weather as rendered' })).toBeVisible()
    await expect.element(closingNote(screen)).toHaveTextContent('It stopped after 20 steps. Send a message to let it go on.')

    await expectAccessible()
    await expectNoHorizontalOverflow()
  })

  describe('the composer on a phone', () => {
    const composerOf = (screen: AssistantScreen) => screen.container.querySelector('form.composer')!

    it('rests at most 72 px high, with all example prompts above it and Send beside the field', async () => {
      fakeAssistant()
      await resizeTo(390, 844)
      try {
        const screen = await mountAssistant()
        const composer = composerOf(screen).getBoundingClientRect()
        expect(composer.height).toBeLessThanOrEqual(72)
        for (const prompt of EXAMPLE_PROMPTS)
          expect(screen.getByRole('button', { name: prompt }).element().getBoundingClientRect().bottom).toBeLessThanOrEqual(composer.top)

        const send = screen.getByRole('button', { name: 'Send' }).element().getBoundingClientRect()
        const field = input(screen).element().getBoundingClientRect()
        expect(send.height).toBeGreaterThanOrEqual(44)
        expect(send.left).toBeGreaterThanOrEqual(field.right)
        expect(send.top).toBeLessThan(field.bottom)
        await expectAccessible()
      }
      finally {
        await resetViewport()
      }
    })

    it('grows with what is typed, then scrolls inside itself with Send in view', async () => {
      fakeAssistant()
      await resizeTo(390, 844)
      try {
        const screen = await mountAssistant()
        const field = input(screen).element() as HTMLTextAreaElement
        const rest = field.getBoundingClientRect().height
        await input(screen).click()
        await userEvent.keyboard('1{Shift>}{Enter}{/Shift}2')
        await expect.poll(() => field.getBoundingClientRect().height).toBeGreaterThan(rest)
        const two = field.getBoundingClientRect().height

        await userEvent.keyboard('{Shift>}{Enter}{/Shift}3{Shift>}{Enter}{/Shift}4{Shift>}{Enter}{/Shift}5{Shift>}{Enter}{/Shift}6')
        await expect.poll(() => field.getBoundingClientRect().height).toBeGreaterThan(two)
        const six = field.getBoundingClientRect().height
        await userEvent.keyboard('{Shift>}{Enter}{/Shift}7{Shift>}{Enter}{/Shift}8')
        await expect.poll(() => field.scrollHeight).toBeGreaterThan(field.clientHeight)
        expect(field.getBoundingClientRect().height).toBeLessThan(six + 60)
        const send = screen.getByRole('button', { name: 'Send' }).element().getBoundingClientRect()
        expect(send.bottom).toBeLessThanOrEqual(window.innerHeight)
      }
      finally {
        await resetViewport()
      }
    })
  })
})
