import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { SettingsModule } from '../settings/settings.module.js'
import { InstanceTimeZone } from './instance-time-zone.js'
import { InstanceController } from './instance.controller.js'

@Module({
  imports: [ConfigModule, SettingsModule],
  controllers: [InstanceController],
  providers: [InstanceTimeZone],
  exports: [InstanceTimeZone],
})
export class InstanceModule {}
