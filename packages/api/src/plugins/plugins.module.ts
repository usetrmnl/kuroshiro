import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Alert } from '../alerts/entities/alert.entity.js'
import { DeviceModelsModule } from '../device-models/device-models.module.js'
import { DevicePreviewModule } from '../device-models/device-preview.module.js'
import { DeviceSensorsModule } from '../device-sensors/device-sensors.module.js'
import { Device } from '../devices/devices.entity.js'
import { InstanceModule } from '../instance/instance.module.js'
import { DeviceScreen } from '../screens/device-screen.entity.js'
import { Screen } from '../screens/screens.entity.js'
import { DevicePlugin } from './entities/device-plugin.entity.js'
import { PluginDataSource } from './entities/plugin-data-source.entity.js'
import { PluginFieldValue } from './entities/plugin-field-value.entity.js'
import { PluginField } from './entities/plugin-field.entity.js'
import { PluginTemplate } from './entities/plugin-template.entity.js'
import { Plugin } from './entities/plugin.entity.js'
import { FrameworkVersionsController } from './framework-versions.controller.js'
import { WebhookPluginGuard } from './guards/webhook-plugin.guard.js'
import { PluginsController } from './plugins.controller.js'
import { PluginsService } from './plugins.service.js'
import { RecipeGalleryController } from './recipe-gallery.controller.js'
import { DataSourceFetchOutcomeService } from './services/data-source-fetch-outcome.service.js'
import { FrameworkVersionsService } from './services/framework-versions.service.js'
import { PluginAssignmentsService } from './services/plugin-assignments.service.js'
import { PluginDataFetcherService } from './services/plugin-data-fetcher.service.js'
import { PluginDataResolverService } from './services/plugin-data-resolver.service.js'
import { PluginDataSourceStateService } from './services/plugin-data-source-state.service.js'
import { PluginDraftRenderService } from './services/plugin-draft-render.service.js'
import { PluginExporterService } from './services/plugin-exporter.service.js'
import { PluginFieldValuesService } from './services/plugin-field-values.service.js'
import { PluginImporterService } from './services/plugin-importer.service.js'
import { PluginOAuthService } from './services/plugin-oauth.service.js'
import { PluginPreviewDataService } from './services/plugin-preview-data.service.js'
import { PluginReadsService } from './services/plugin-reads.service.js'
import { PluginRefreshService } from './services/plugin-refresh.service.js'
import { PluginRenderCacheService } from './services/plugin-render-cache.service.js'
import { PluginRendererService } from './services/plugin-renderer.service.js'
import { PluginSchedulerService } from './services/plugin-scheduler.service.js'
import { PluginTemplateContextService } from './services/plugin-template-context.service.js'
import { PluginTransformService } from './services/plugin-transform.service.js'
import { RecipeGalleryService } from './services/recipe-gallery.service.js'
import { RecipeUpdateService } from './services/recipe-update.service.js'
import { WebhookIngestService } from './services/webhook-ingest.service.js'
import { WebhookIngestController } from './webhook-ingest.controller.js'

@Module({
  imports: [
    ConfigModule,
    DeviceModelsModule,
    DevicePreviewModule,
    DeviceSensorsModule,
    InstanceModule,
    TypeOrmModule.forFeature([
      Plugin,
      DevicePlugin,
      PluginDataSource,
      PluginTemplate,
      PluginField,
      PluginFieldValue,
      Screen,
      DeviceScreen,
      Device,
      Alert,
    ]),
  ],
  controllers: [PluginsController, FrameworkVersionsController, RecipeGalleryController, WebhookIngestController],
  providers: [
    PluginsService,
    PluginReadsService,
    PluginPreviewDataService,
    PluginDraftRenderService,
    PluginAssignmentsService,
    DataSourceFetchOutcomeService,
    PluginDataSourceStateService,
    PluginDataFetcherService,
    PluginDataResolverService,
    PluginOAuthService,
    PluginRendererService,
    PluginSchedulerService,
    PluginImporterService,
    PluginExporterService,
    PluginTransformService,
    PluginRenderCacheService,
    PluginTemplateContextService,
    PluginFieldValuesService,
    PluginRefreshService,
    FrameworkVersionsService,
    RecipeGalleryService,
    RecipeUpdateService,
    WebhookIngestService,
    WebhookPluginGuard,
  ],
  exports: [PluginsService, PluginReadsService, PluginPreviewDataService, PluginDraftRenderService, PluginAssignmentsService, PluginSchedulerService, PluginDataFetcherService, PluginDataResolverService, PluginRendererService, PluginTransformService, PluginRenderCacheService, PluginTemplateContextService, PluginImporterService, PluginExporterService, PluginFieldValuesService],
})
export class PluginsModule {}
