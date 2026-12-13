import { Module } from '@nestjs/common'
import { SettingsModule } from '../settings/settings.module.js'
import { AssistantController } from './assistant.controller.js'
import { AssistantService } from './assistant.service.js'

@Module({
  imports: [SettingsModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
