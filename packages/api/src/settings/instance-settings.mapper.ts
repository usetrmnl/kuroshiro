import type { BooleanSettingKey, FallbackSource, InstanceSettingsResponse, InstanceSettingValue, SettingKey, TextSettingKey } from 'kuroshiro-shared'
import type { InstanceSettings } from './entities/instance-settings.entity.js'
import { BOOLEAN_SETTING_KEYS, CONFIGURATION_REDACTION_SENTINEL, SETTING_KEYS, TEXT_SETTING_KEYS } from 'kuroshiro-shared'

interface SettingFallback<T> {
  value: T
  source: FallbackSource
}

export type InstanceSettingsFallbacks = Record<SettingKey, SettingFallback<number>> & Record<BooleanSettingKey, SettingFallback<boolean>> & Record<TextSettingKey, SettingFallback<string | null>>

/** The Settings whose value is a secret: the admin API answers the Redaction Sentinel in its place (ADR-0028). */
export const SECRET_TEXT_SETTING_KEYS: readonly TextSettingKey[] = ['assistantApiKey']

function toInstanceSettingValue<T>(override: T | null, fallback: SettingFallback<T>): InstanceSettingValue<T> {
  return { override, value: override ?? fallback.value, fallbackSource: fallback.source, fallbackValue: fallback.value }
}

function redacted(text: string | null): string | null {
  return text === null ? null : CONFIGURATION_REDACTION_SENTINEL
}

function toTextSettingValue(key: TextSettingKey, row: InstanceSettings | null, fallback: SettingFallback<string | null>): InstanceSettingValue<string | null> {
  const read = toInstanceSettingValue(row?.[key] || null, fallback)
  if (!SECRET_TEXT_SETTING_KEYS.includes(key))
    return read
  return { ...read, override: redacted(read.override), value: redacted(read.value), fallbackValue: redacted(read.fallbackValue) }
}

export function toInstanceSettingsResponse(row: InstanceSettings | null, fallbacks: InstanceSettingsFallbacks): InstanceSettingsResponse {
  const numeric = Object.fromEntries(SETTING_KEYS.map(key =>
    [key, toInstanceSettingValue(row?.[key] ?? null, fallbacks[key])],
  )) as Record<SettingKey, InstanceSettingValue>
  const booleans = Object.fromEntries(BOOLEAN_SETTING_KEYS.map(key =>
    [key, toInstanceSettingValue(row?.[key] ?? null, fallbacks[key])],
  )) as Record<BooleanSettingKey, InstanceSettingValue<boolean>>
  const texts = Object.fromEntries(TEXT_SETTING_KEYS.map(key =>
    [key, toTextSettingValue(key, row, fallbacks[key])],
  )) as Record<TextSettingKey, InstanceSettingValue<string | null>>
  return { ...numeric, ...booleans, ...texts }
}
