import { describe, expect, it } from 'vitest'
import { DEVICES_ENTRY, indexOfCurrentEntry, namedDeviceEntries, sectionEntries } from '../barEntries'

const entryFor = (name: string) => namedDeviceEntries([{ id: 'd1', name }])[0]!

describe('a Device\'s bar entry', () => {
  it('cuts an emoji name by characters, never inside an emoji', () => {
    expect(entryFor('Kitchen display🍳 and grill')).toEqual({
      label: 'Kitchen display🍳…',
      fullName: 'Kitchen display🍳 and grill',
      to: '/devices/d1',
    })
  })

  it('leaves a name of 16 characters whole when an emoji makes it longer than 16 code units', () => {
    expect(entryFor('Kitchen display🍳')).toEqual({ label: 'Kitchen display🍳', to: '/devices/d1' })
  })
})

describe('the sections after the Devices', () => {
  it('are Plugins and Instance while the Assistant is off', () => {
    expect(sectionEntries(false).map(entry => entry.label)).toEqual(['Plugins', 'Instance'])
  })

  it('have the Assistant between the two while it is on, current at its page', () => {
    const entries = sectionEntries(true)

    expect(entries.map(entry => entry.label)).toEqual(['Plugins', 'Assistant', 'Instance'])
    expect(entries[indexOfCurrentEntry(entries, '/assistant')]?.label).toBe('Assistant')
  })
})

describe('the Devices entry', () => {
  it.each(['/devices', '/connect', '/device-groups/x', '/device-groups/x/screens/new'])('is current at %s', (path) => {
    expect(indexOfCurrentEntry([DEVICES_ENTRY], path)).toBe(0)
  })
})
