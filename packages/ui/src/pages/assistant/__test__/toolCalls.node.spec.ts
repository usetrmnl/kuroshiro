import type { ToolCallPart } from '../toolCalls'
import { describe, expect, it } from 'vitest'
import { pluginNamesIn, toolCallOf, toolCallStory } from '../toolCalls'

const WEATHER = { id: 'weather', name: 'Morning weather' }

function call(tool: string, part: Partial<ToolCallPart>): ToolCallPart {
  return { type: `tool-${tool}`, toolCallId: 'call-1', state: 'output-available', input: {}, output: {}, ...part } as ToolCallPart
}

const noNames = new Map<string, string>()

describe('toolCallOf', () => {
  it('answers a tool part and nothing for text', () => {
    const part = call('get-plugin', {})
    expect(toolCallOf(part)).toBe(part)
    expect(toolCallOf({ type: 'text', text: 'Done.' })).toBeUndefined()
  })
})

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
    expect(toolCallStory(call('create-plugin', { input: { name: 'Morning weather', kind: 'Poll' }, output: WEATHER }), noNames)).toEqual({
      state: 'done',
      words: 'Created',
      plugin: { name: 'Morning weather', to: '/plugins/weather' },
    })
  })

  it('names a Plugin that is being created before it has an id', () => {
    expect(toolCallStory(call('create-plugin', { state: 'input-available', input: { name: 'Morning weather' }, output: undefined }), noNames)).toEqual({
      state: 'running',
      words: 'Creating',
      plugin: { name: 'Morning weather' },
    })
  })

  it('names a Plugin a call only gave the id of by what an earlier call answered', () => {
    const names = new Map([['weather', 'Morning weather']])
    expect(toolCallStory(call('preview-plugin-data', { input: { id: 'weather' } }), names)).toEqual({
      state: 'done',
      words: 'Read the data of',
      plugin: { name: 'Morning weather', to: '/plugins/weather' },
    })
  })

  it('says "this Plugin" for an id no call has named', () => {
    expect(toolCallStory(call('get-plugin', { state: 'input-available', input: { id: 'weather' }, output: undefined }), noNames).plugin)
      .toEqual({ name: 'this Plugin', to: '/plugins/weather' })
  })

  it('has no Plugin for the list', () => {
    expect(toolCallStory(call('list-plugins', { output: [WEATHER] }), noNames)).toEqual({ state: 'done', words: 'Listed the Plugins' })
  })

  it('carries a render as an image address', () => {
    const story = toolCallStory(call('render-plugin', { input: { id: 'weather' }, output: { render: 'image', image: 'AAAA', mediaType: 'image/png' } }), noNames)
    expect(story).toMatchObject({ state: 'done', words: 'Rendered', image: 'data:image/png;base64,AAAA' })
  })

  it('tells a Liquid error as a render that failed, in Liquid\'s words', () => {
    const story = toolCallStory(call('render-plugin', { input: { id: 'weather' }, output: { render: 'liquid-error', text: 'tag "iff" not found, line 3' } }), noNames)
    expect(story).toMatchObject({ state: 'failed', words: 'Could not render', detail: 'tag "iff" not found, line 3' })
  })

  it('tells a refused call with what the tool said', () => {
    const story = toolCallStory(call('update-plugin', { state: 'output-error', input: { id: 'weather' }, output: undefined, errorText: '{ "code": "validation" }' }), noNames)
    expect(story).toMatchObject({ state: 'failed', words: 'Could not change', detail: '{ "code": "validation" }' })
  })

  it('is running while the input still streams, with no Plugin yet', () => {
    expect(toolCallStory(call('update-plugin', { state: 'input-streaming', input: undefined, output: undefined }), noNames))
      .toEqual({ state: 'running', words: 'Changing', plugin: { name: 'this Plugin' } })
  })

  it('is stopped, not running, once its turn has ended without its answer', () => {
    expect(toolCallStory(call('render-plugin', { state: 'input-available', input: { id: 'weather' }, output: undefined }), noNames, false))
      .toMatchObject({ state: 'stopped', words: 'Stopped while rendering' })
  })

  it('names a tool it does not know', () => {
    expect(toolCallStory(call('delete-everything', {}), noNames)).toEqual({ state: 'done', words: 'Called delete-everything' })
  })
})
