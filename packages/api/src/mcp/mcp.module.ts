import { Module } from '@nestjs/common'
import { PluginsModule } from '../plugins/plugins.module.js'
import { SettingsModule } from '../settings/settings.module.js'
import { McpToolsService } from './mcp-tools.service.js'
import { McpController } from './mcp.controller.js'

@Module({
  imports: [PluginsModule, SettingsModule],
  controllers: [McpController],
  providers: [McpToolsService],
  exports: [McpToolsService],
})
export class McpModule {}
