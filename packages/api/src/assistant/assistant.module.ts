import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { McpModule } from '../mcp/mcp.module.js'
import { SettingsModule } from '../settings/settings.module.js'
import { AssistantController } from './assistant.controller.js'
import { AssistantService } from './assistant.service.js'

@Module({
  imports: [ConfigModule, SettingsModule, McpModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
