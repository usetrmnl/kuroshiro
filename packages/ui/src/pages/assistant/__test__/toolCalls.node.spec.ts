import type { UIMessage } from 'ai'
import type { ToolCallPart } from '../toolCalls'
import { describe, expect, it } from 'vitest'
import { keptRenderImages, pluginNamesIn, repeatable, toolCallStory, withoutRenderImages } from '../toolCalls'

const WEATHER = { id: 'weather', name: 'Morning weather' }

function call(tool: string, part: Partial<ToolCallPart>): ToolCallPart {
  return { type: `tool-${tool}`, toolCallId: 'call-1', state: 'output-available', input: {}, output: {}, ...part } as ToolCallPart
}

const noNames = new Map<string, string>()

describe('pluginNamesIn', () => {
  it('reads the names off what the tools answered, the newest last', () => {
    const names = pluginNamesIn([
      call('list-plugins', { output: [WEATHER, { id: 'calendar', name: 'Calendar' }] }),
      call('update-plugin', { input: { id: 'weather' }, output: { id: 'weather', name: 'Weather at dawn' } }),
      call('get-plugin', { state: 'input-available', input: { id: 'calendar' }, output: undefined }),
    ])
    expect(Object.fromEntries(names)).toEqual({ weather: 'Weather at dawn', calendar: 'Calendar' })
  })
})

describe('toolCallStory', () => {
  it('links a created Plugin by the id the tool answered', () => {
    expect(toolCallStory(call('create-plugin', { input: { name: 'Morning weather', kind: 'Poll' }, output: WEATHER }), noNames, true)).toEqual({
      state: 'done',
      words: 'Created',
      plugin: { name: 'Morning weather', to: '/plugins/weather' },
    })
  })

  it('names a Plugin that is being created before it has an id', () => {
    expect(toolCallStory(call('create-plugin', { state: 'input-available', input: { name: 'Morning weather' }, output: undefined }), noNames, true)).toEqual({
      state: 'running',
      words: 'Creating',
      plugin: { name: 'Morning weather' },
    })
  })

  it('names a Plugin a call only gave the id of by what an earlier call answered', () => {
    const names = new Map([['weather', 'Morning weather']])
    expect(toolCallStory(call('preview-plugin-data', { input: { id: 'weather' } }), names, true)).toEqual({
      state: 'done',
      words: 'Read the data of',
      plugin: { name: 'Morning weather', to: '/plugins/weather' },
    })
  })

  it('says "this Plugin" for an id no call has named', () => {
    expect(toolCallStory(call('get-plugin', { state: 'input-available', input: { id: 'weather' }, output: undefined }), noNames, true).plugin)
      .toEqual({ name: 'this Plugin', to: '/plugins/weather' })
  })

  it.each(['preview-plugin-data', 'render-plugin'])('does not take the instance name override of %s for the Plugin\'s name', (tool) => {
    expect(toolCallStory(call(tool, { input: { id: 'weather', name: 'Kitchen wall' } }), noNames, true).plugin)
      .toEqual({ name: 'this Plugin', to: '/plugins/weather' })
  })

  it('names a Plugin that is being changed by the name it is given', () => {
    expect(toolCallStory(call('update-plugin', { state: 'input-available', input: { id: 'weather', name: 'Weather at dawn' }, output: undefined }), noNames, true).plugin)
      .toEqual({ name: 'Weather at dawn', to: '/plugins/weather' })
  })

  it('has no Plugin for the list', () => {
    expect(toolCallStory(call('list-plugins', { output: [WEATHER] }), noNames, true)).toEqual({ state: 'done', words: 'Listed the Plugins' })
  })

  it('carries a render as an image address', () => {
    const story = toolCallStory(call('render-plugin', { input: { id: 'weather' }, output: { render: 'image', image: 'AAAA', mediaType: 'image/png' } }), noNames, true)
    expect(story).toMatchObject({ state: 'done', words: 'Rendered', image: 'data:image/png;base64,AAAA' })
  })

  it('tells a Liquid error as a render that failed, in Liquid\'s words', () => {
    const story = toolCallStory(call('render-plugin', { input: { id: 'weather' }, output: { render: 'liquid-error', text: 'tag "iff" not found, line 3' } }), noNames, true)
    expect(story).toMatchObject({ state: 'failed', words: 'Could not render', detail: 'tag "iff" not found, line 3' })
  })

  it('tells a refused call with what the tool said', () => {
    const story = toolCallStory(call('update-plugin', { state: 'output-error', input: { id: 'weather' }, output: undefined, errorText: '{ "code": "validation" }' }), noNames, true)
    expect(story).toMatchObject({ state: 'failed', words: 'Could not change', detail: '{ "code": "validation" }' })
  })

  it('is running while the input still streams, with no Plugin yet', () => {
    expect(toolCallStory(call('update-plugin', { state: 'input-streaming', input: undefined, output: undefined }), noNames, true))
      .toEqual({ state: 'running', words: 'Changing', plugin: { name: 'this Plugin' } })
  })

  it('is stopped, not running, once its turn has ended without its answer', () => {
    expect(toolCallStory(call('render-plugin', { state: 'input-available', input: { id: 'weather' }, output: undefined }), noNames, false))
      .toMatchObject({ state: 'stopped', words: 'Stopped while rendering' })
  })

  it('names a tool it does not know', () => {
    expect(toolCallStory(call('delete-everything', {}), noNames, true)).toEqual({ state: 'done', words: 'Called delete-everything' })
  })
})

describe('repeatable', () => {
  const asked: UIMessage = { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Make a Plugin.' }] }
  const answering = (...parts: UIMessage['parts']): UIMessage => ({ id: 'a1', role: 'assistant', parts })

  it('is a turn that failed before anything was answered, or with text alone', () => {
    expect(repeatable([asked])).toBe(true)
    expect(repeatable([asked, answering({ type: 'text', text: 'Let me' })])).toBe(true)
  })

  it('is not a turn that made a tool call, which asking again would make a second time', () => {
    expect(repeatable([asked, answering(call('create-plugin', { input: { name: 'Tides' } }))])).toBe(false)
  })

  it('is not an empty conversation', () => {
    expect(repeatable([])).toBe(false)
  })
})

describe('withoutRenderImages', () => {
  it('drops the image of each render and leaves every other part as it was', () => {
    const read = call('get-plugin', { toolCallId: 'call-1', input: { id: 'weather' }, output: WEATHER })
    const failed = call('render-plugin', { toolCallId: 'call-2', output: { render: 'liquid-error', text: 'tag "iff" not found' } })
    const rendered = call('render-plugin', { toolCallId: 'call-3', input: { id: 'weather' }, output: { render: 'image', image: 'AAAA', mediaType: 'image/png' } })
    const text = { type: 'text' as const, text: 'It rendered.' }
    const messages: UIMessage[] = [{ id: 'a1', role: 'assistant', parts: [read, failed, rendered, text] }]

    expect(withoutRenderImages(messages)).toEqual([
      { id: 'a1', role: 'assistant', parts: [read, failed, { ...rendered, output: { render: 'image' } }, text] },
    ])
  })
})

describe('keptRenderImages', () => {
  const rendered = (image: string) => call('render-plugin', { output: { render: 'image', image, mediaType: 'image/png' } })

  it('answers the address of the image a tool call holds', () => {
    const images = keptRenderImages()

    expect(images.of(call('render-plugin', { state: 'input-available', output: undefined }))).toBeUndefined()
    expect(images.of(rendered('AAAA'))).toBe('data:image/png;base64,AAAA')
    expect(images.of(rendered('AAAA'))).toBe('data:image/png;base64,AAAA')
  })

  it('answers the new image when a provider gives a later call the id of an earlier one', () => {
    const images = keptRenderImages()
    images.of(rendered('AAAA'))

    expect(images.of(rendered('BBBB'))).toBe('data:image/png;base64,BBBB')
  })
})
