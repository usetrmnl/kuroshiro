import { Buffer } from 'node:buffer'
import { TRMNL_FRAMEWORK_VERSION } from 'kuroshiro-shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PluginDraftRenderService } from '../services/plugin-draft-render.service.js'
import { PluginPreviewDataService } from '../services/plugin-preview-data.service.js'
import { PluginRendererService } from '../services/plugin-renderer.service.js'

const PLUGIN_ID = '00000000-0000-4000-8000-000000000001'
const DEVICE_ID = '00000000-0000-4000-8000-000000000002'
const TARGET = { model: { width: 800, height: 480 }, palette: { id: 'bw' } }
const PNG = Buffer.from('png')

function build(pluginOverrides: object = {}) {
  const plugin = {
    id: PLUGIN_ID,
    name: 'Weather',
    dither: true,
    noScreenPadding: false,
    darkMode: true,
    frameworkVersion: '3.0.0',
    dataSources: [],
    fields: [],
    templates: [{ layout: 'full', liquidMarkup: '<p>stored {{ city }}</p>' }],
    ...pluginOverrides,
  }
  const device = { id: DEVICE_ID }
  const deviceSensors = { findForDevice: vi.fn().mockResolvedValue([]) }
  const templateContext = { contextFor: vi.fn().mockResolvedValue({ context: { city: 'Oslo', trmnl: {} } }) }
  const pluginRepository = { findOne: vi.fn().mockResolvedValue(plugin) }
  const deviceRepository = { findOneBy: vi.fn().mockResolvedValue(device) }
  const deviceModels = { renderTargetFor: vi.fn().mockResolvedValue(TARGET) }
  const preview = new PluginPreviewDataService(pluginRepository as never, deviceRepository as never, deviceSensors as never, templateContext as never, deviceModels as never)
  const renderer = new PluginRendererService({ name: 'UTC' } as never)
  const devicePreview = { renderTo: vi.fn().mockResolvedValue({ buffer: PNG, signal: 'none' }) }
  const service = new PluginDraftRenderService(preview, deviceModels as never, renderer, devicePreview as never)
  return { service, plugin, device, pluginRepository, deviceRepository, deviceSensors, templateContext, deviceModels, devicePreview }
}

describe('pluginDraftRenderService', () => {
  beforeEach(() => vi.clearAllMocks())

  it('answers the Liquid error of a Template that fails, and draws nothing', async () => {
    const { service, devicePreview } = build()

    const result = await service.render(PLUGIN_ID, { size: 'full', templates: [{ size: 'full', liquidMarkup: '{% if %}' }] })

    expect(result.kind).toBe('error')
    expect(devicePreview.renderTo).not.toHaveBeenCalled()
  })

  it('draws the draft Template over the stored data, for the default Device Model with no Device', async () => {
    const { service, deviceModels, templateContext, devicePreview } = build()

    const result = await service.render(PLUGIN_ID, { size: 'full', templates: [{ size: 'full', liquidMarkup: '<p>draft {{ city }}</p>' }], fieldValues: { city: 'Oslo' } })

    expect(result).toEqual({ kind: 'image', png: PNG })
    expect(deviceModels.renderTargetFor).toHaveBeenCalledWith({})
    expect(templateContext.contextFor.mock.calls[0]![2]).toMatchObject({ fieldValues: { city: 'Oslo' } })
    const [target, body, frameworkVersion, dither, modifiers] = devicePreview.renderTo.mock.calls[0]!
    expect(target).toBe(TARGET)
    expect(body).toContain('<p>draft Oslo</p>')
    expect(frameworkVersion).toBe('3.0.0')
    expect(dither).toBe(true)
    expect(modifiers).toEqual({ noScreenPadding: false, darkMode: true })
  })

  it('reads the stored Templates when the draft has none', async () => {
    const { service, devicePreview } = build()

    await service.render(PLUGIN_ID, { size: 'full' })

    expect(devicePreview.renderTo.mock.calls[0]![1]).toContain('<p>stored Oslo</p>')
  })

  it('renders as the named Device would receive it: its target, Sensors and trmnl.device', async () => {
    const { service, deviceSensors, deviceModels, templateContext, devicePreview, device } = build()

    await service.render(PLUGIN_ID, { size: 'full', deviceId: DEVICE_ID })

    expect(deviceSensors.findForDevice).toHaveBeenCalledWith(DEVICE_ID)
    expect(templateContext.contextFor.mock.calls[0]![1]).toEqual([])
    expect(deviceModels.renderTargetFor).toHaveBeenCalledWith(device)
    expect(devicePreview.renderTo.mock.calls[0]![0]).toBe(TARGET)
  })

  it('draws a slot size as in a Mashup, with the Instance Framework Version and no modifiers', async () => {
    const { service, devicePreview } = build()

    await service.render(PLUGIN_ID, { size: 'quadrant' })

    const [, body, frameworkVersion, , modifiers] = devicePreview.renderTo.mock.calls[0]!
    expect(body).toContain('mashup')
    expect(frameworkVersion).toBe(TRMNL_FRAMEWORK_VERSION)
    expect(modifiers).toEqual({})
  })

  it('refuses a Plugin or a Device that does not exist', async () => {
    const missingPlugin = build()
    missingPlugin.pluginRepository.findOne.mockResolvedValue(null)
    await expect(missingPlugin.service.render(PLUGIN_ID, { size: 'full' })).rejects.toMatchObject({ message: 'Plugin not found' })

    const missingDevice = build()
    missingDevice.deviceRepository.findOneBy.mockResolvedValue(null)
    await expect(missingDevice.service.render(PLUGIN_ID, { size: 'full', deviceId: DEVICE_ID })).rejects.toMatchObject({ message: 'Device not found' })
  })
})
