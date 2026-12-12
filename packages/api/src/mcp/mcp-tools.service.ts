import type { PluginSummary, PreviewData, TemplateSize } from 'kuroshiro-shared'
import type { DraftRender, DraftTemplate } from '../plugins/services/plugin-draft-render.service.js'
import type { McpPluginDetail } from './mcp-redaction.js'
import { Injectable } from '@nestjs/common'
import { ApiValidationPipe } from '../errors/api-validation.pipe.js'
import { CreatePluginDto } from '../plugins/dto/create-plugin.dto.js'
import { PreviewDataDto } from '../plugins/dto/preview-data.dto.js'
import { UpdatePluginDto } from '../plugins/dto/update-plugin.dto.js'
import { PluginsService } from '../plugins/plugins.service.js'
import { PluginDraftRenderService } from '../plugins/services/plugin-draft-render.service.js'
import { PluginPreviewDataService } from '../plugins/services/plugin-preview-data.service.js'
import { PluginReadsService } from '../plugins/services/plugin-reads.service.js'
import { keepStoredFieldValues, keepStoredHeaders, redactPluginDetail } from './mcp-redaction.js'

type Input = Record<string, unknown>
interface DraftSource { id?: string, headers?: Record<string, string> }
type FieldValues = Record<string, string | null> | undefined

/** The part of a write that carries secrets, with each sentinel the client sent back replaced by what is stored. */
function withStoredSecrets(input: Input, storedSources: Array<{ id: string, headers?: Record<string, string> | null }> | null): Input {
  return {
    ...input,
    ...(Array.isArray(input.dataSources) && storedSources && { dataSources: keepStoredHeaders(input.dataSources as DraftSource[], storedSources) }),
    ...('fieldValues' in input && { fieldValues: keepStoredFieldValues(input.fieldValues as FieldValues) }),
  }
}

/**
 * What the MCP Server's tools do (ADR-0080): the services the admin API's controllers call, with the same
 * validation, answered as the same wire types with every secret redacted. The tools never touch an entity.
 */
@Injectable()
export class McpToolsService {
  private readonly validation = new ApiValidationPipe()

  constructor(
    private readonly pluginsService: PluginsService,
    private readonly pluginReads: PluginReadsService,
    private readonly previewDataService: PluginPreviewDataService,
    private readonly draftRender: PluginDraftRenderService,
  ) {}

  private validated<T extends object>(metatype: new () => T, input: Input): Promise<T> {
    return this.validation.transform(input, { type: 'body', metatype }) as Promise<T>
  }

  listPlugins(): Promise<PluginSummary[]> {
    return this.pluginReads.list()
  }

  async getPlugin(id: string): Promise<McpPluginDetail> {
    return redactPluginDetail(await this.pluginReads.detail(id))
  }

  async createPlugin(input: Input): Promise<McpPluginDetail> {
    const dto = await this.validated(CreatePluginDto, input)
    return this.getPlugin(await this.pluginsService.build(dto))
  }

  /** The partial body of `PATCH /api/plugins/:id`: the Data Source list is the whole set, and one left out is deleted. */
  async updatePlugin(id: string, patch: Input): Promise<McpPluginDetail> {
    const stored = await this.pluginsService.requireWhole(id)
    const dto = await this.validated(UpdatePluginDto, withStoredSecrets(patch, stored.dataSources))
    await this.pluginsService.update(id, dto)
    return this.getPlugin(id)
  }

  /** Answers what `POST /api/plugins/:id/preview-data` does: the stored Plugin, or with a draft's Data Sources and Field Values laid over it. */
  async previewPluginData(id: string, draft: Input): Promise<PreviewData> {
    const stored = 'dataSources' in draft ? await this.pluginsService.requireWhole(id) : null
    const dto = await this.validated(PreviewDataDto, { deviceId: null, ...withStoredSecrets(draft, stored?.dataSources ?? null) })
    return this.previewDataService.previewData(id, dto)
  }

  /**
   * Renders the Plugin with the draft laid over what is stored, to the PNG the named Device would receive, or
   * the Liquid error. A sentinel for a header or password keeps the stored value; nothing is saved.
   */
  async renderPlugin(id: string, { size, templates, ...draft }: Input & { size: TemplateSize }): Promise<DraftRender> {
    const stored = 'dataSources' in draft ? await this.pluginsService.requireWhole(id) : null
    const dto = await this.validated(PreviewDataDto, { deviceId: null, ...withStoredSecrets(draft, stored?.dataSources ?? null) })
    return this.draftRender.render(id, { ...dto, size, templates: templates as DraftTemplate[] | undefined })
  }
}
