import type { TemplateProblem, TemplateSize } from 'kuroshiro-shared'
import type { Buffer } from 'node:buffer'
import type { PreviewDataDto } from '../dto/preview-data.dto.js'
import { HttpStatus, Injectable } from '@nestjs/common'
import { effectiveFrameworkVersion, templateBody, templateProblemOf, TRMNL_FRAMEWORK_VERSION } from 'kuroshiro-shared'
import { DeviceModelsService } from '../../device-models/device-models.service.js'
import { DevicePreviewService } from '../../device-models/device-preview.service.js'
import { ApiException } from '../../errors/api.exception.js'
import { Plugin } from '../entities/plugin.entity.js'
import { templateOfSize } from '../plugin-templates.js'
import { withTrmnlDevice } from '../trmnl-device.js'
import { PluginPreviewDataService } from './plugin-preview-data.service.js'
import { PluginRendererService } from './plugin-renderer.service.js'

/** A Template as a draft holds it: what `update-plugin` takes. */
export interface DraftTemplate {
  size: TemplateSize
  liquidMarkup: string
}

export interface DraftRenderInput extends Omit<PreviewDataDto, 'deviceId'> {
  deviceId?: string | null
  size: TemplateSize
  /** The whole set of Templates, as `update-plugin` takes it; left out, the stored ones. */
  templates?: DraftTemplate[]
}

export type DraftRender
  = | { kind: 'error', problem: TemplateProblem }
    | { kind: 'image', png: Buffer }

/**
 * Renders a Plugin as it stands in a draft, to the PNG the named Device would receive (ADR-0080): the data
 * context of a scheduled render, the Liquid renderer and the screen shell and image conversion of `/display`,
 * through the shared browser. A password Field Value reads as dots, as in the preview, so no secret reaches the image; the Data Sources are still fetched with the real one. Nothing is stored: no Screen, cache or Fetch Failure Streak moves.
 */
@Injectable()
export class PluginDraftRenderService {
  constructor(
    private readonly preview: PluginPreviewDataService,
    private readonly deviceModels: DeviceModelsService,
    private readonly renderer: PluginRendererService,
    private readonly devicePreview: DevicePreviewService,
  ) {}

  async render(pluginId: string, { deviceId, size, templates, name, dataSources, fieldValues }: DraftRenderInput): Promise<DraftRender> {
    const { plugin, device, rendering } = await this.preview.renderingOf(pluginId, { deviceId, name, dataSources, fieldValues })
    const deviceContext = device ? await withTrmnlDevice(rendering.context, device, this.deviceModels) : rendering.context

    const template = templateOfSize(templates?.map(({ size: layout, liquidMarkup }) => ({ layout, liquidMarkup }) as Plugin['templates'][number]) ?? plugin.templates, size)
    if (!template)
      throw new ApiException(HttpStatus.BAD_REQUEST, 'validation', 'There is no Template to render: send a full Template.')

    let html: string
    try {
      html = await this.renderer.render(template.liquidMarkup, deviceContext)
    }
    catch (error) {
      return { kind: 'error', problem: templateProblemOf(error) }
    }

    const target = await this.deviceModels.renderTargetFor(device ?? {})
    // As a Screen of the Plugin is drawn: the full size with the Plugin's Framework Version and modifiers, a slot size as in a Mashup.
    const isFull = size === 'full'
    const { buffer } = await this.devicePreview.renderTo(
      target,
      templateBody(size, html),
      isFull ? effectiveFrameworkVersion(plugin.frameworkVersion) : TRMNL_FRAMEWORK_VERSION,
      plugin.dither,
      isFull ? { noScreenPadding: plugin.noScreenPadding, darkMode: plugin.darkMode } : {},
    )
    return { kind: 'image', png: buffer }
  }
}
