import type { UpdateInstanceSettingsInput } from 'kuroshiro-shared'
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateBy } from 'class-validator'
import { MAX_TEXT_SETTING_LENGTH, SETTING_BOUNDS } from 'kuroshiro-shared'
import { ASSISTANT_BASE_URL_MESSAGE, isSavableAssistantBaseUrl } from '../assistant-base-url.js'

export class UpdateInstanceSettingsDto implements UpdateInstanceSettingsInput {
  @IsOptional()
  @IsInt()
  @Min(SETTING_BOUNDS.lowBatteryPercent.min)
  @Max(SETTING_BOUNDS.lowBatteryPercent.max!)
  lowBatteryPercent?: number | null

  @IsOptional()
  @IsInt()
  @Min(SETTING_BOUNDS.offlineMultiplier.min)
  offlineMultiplier?: number | null

  @IsOptional()
  @IsInt()
  @Min(SETTING_BOUNDS.fetchFailureThreshold.min)
  fetchFailureThreshold?: number | null

  @IsOptional()
  @IsInt()
  @Min(SETTING_BOUNDS.alertReminderHours.min)
  alertReminderHours?: number | null

  @IsOptional()
  @IsInt()
  @Min(SETTING_BOUNDS.alertRetentionDays.min)
  alertRetentionDays?: number | null

  @IsOptional()
  @IsInt()
  @Min(SETTING_BOUNDS.deviceLogRetentionDays.min)
  deviceLogRetentionDays?: number | null

  @IsOptional()
  @IsBoolean()
  firmwareAutoUpdate?: boolean | null

  @IsOptional()
  @IsBoolean()
  mcpEnabled?: boolean | null

  @IsOptional()
  @IsString()
  @MaxLength(MAX_TEXT_SETTING_LENGTH)
  @ValidateBy({ name: 'isAssistantBaseUrl', validator: { validate: isSavableAssistantBaseUrl, defaultMessage: () => ASSISTANT_BASE_URL_MESSAGE } })
  assistantBaseUrl?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(MAX_TEXT_SETTING_LENGTH)
  assistantModel?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(MAX_TEXT_SETTING_LENGTH)
  assistantApiKey?: string | null
}
