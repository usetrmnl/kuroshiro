import type { FallbackSource } from 'kuroshiro-shared'
import process from 'node:process'
import { Logger } from '@nestjs/common'
import { BOOLEAN_SETTING_ENV_VARS, SETTING_ENV_VARS, TEXT_SETTING_ENV_VARS } from 'kuroshiro-shared'
import cron from 'node-cron'
import { isSavableAssistantBaseUrl } from '../settings/assistant-base-url.js'
import { isHostOrRange } from '../utils/ssrfGuard.js'
import { ENV_VARS, RENAMED_ENV_VARS } from './env-vars.js'

const DEFAULT_LOW_BATTERY_PERCENT = 20
const DEFAULT_OFFLINE_MULTIPLIER = 3
const DEFAULT_FETCH_FAILURE_THRESHOLD = 3
const DEFAULT_ALERT_REMINDER_HOURS = 0
const DEFAULT_ALERT_RETENTION_DAYS = 90
const DEFAULT_DEVICE_LOG_RETENTION_DAYS = 30
const DEFAULT_MCP_ENABLED = false
const DEFAULT_ALERT_SWEEP_CRON = '*/5 * * * *'

const KNOWN_ENV_VARS = new Set<string>([...Object.values(ENV_VARS), ...Object.values(SETTING_ENV_VARS), ...Object.values(BOOLEAN_SETTING_ENV_VARS), ...Object.values(TEXT_SETTING_ENV_VARS)])

function unknownEnvVarWarning(name: string): string {
  const ignored = `${name} is set but Kuroshiro does not read it; it is ignored`
  const replacement = RENAMED_ENV_VARS[name]
  return replacement ? `${ignored}. Use ${replacement} instead` : ignored
}

export function unknownEnvVarWarnings(env: Record<string, string | undefined>): string[] {
  return Object.keys(env)
    .filter(name => name.startsWith('KUROSHIRO_') && !KNOWN_ENV_VARS.has(name))
    .map(unknownEnvVarWarning)
}

/** A misspelt or outdated variable name otherwise falls back to the default without a word. */
export function logUnknownEnvVars(): void {
  const logger = new Logger('config')
  unknownEnvVarWarnings(process.env).forEach(warning => logger.warn(warning))
}

interface ParsedEnv<T> {
  value: T
  source: FallbackSource
}

/** Falls back to `defaultValue` (with a logged warning) for an unset or non-numeric env var — reports whether the env var or the default actually won, for Instance Settings (ADR-0027) to show as a Setting's fallback source. */
function parseIntEnv(name: string, defaultValue: number): ParsedEnv<number> {
  const raw = process.env[name]
  if (!raw)
    return { value: defaultValue, source: 'default' }
  const parsed = Number.parseInt(raw, 10)
  if (Number.isNaN(parsed)) {
    console.warn(`${name} is not a valid number ("${raw}"), falling back to ${defaultValue}`)
    return { value: defaultValue, source: 'default' }
  }
  return { value: parsed, source: 'env' }
}

/** A text Setting's fallback: the trimmed variable, or `null` when it is unset or blank — a text Setting has no built-in default. */
function parseTextEnv(name: string): ParsedEnv<string | null> {
  const raw = process.env[name]?.trim()
  return raw ? { value: raw, source: 'env' } : { value: null, source: 'default' }
}

/** `true` or `false` (any case) from the environment; anything else is ignored with a logged warning, as for a number. */
function parseBooleanEnv(name: string, defaultValue: boolean): ParsedEnv<boolean> {
  const raw = process.env[name]?.trim().toLowerCase()
  if (!raw)
    return { value: defaultValue, source: 'default' }
  if (raw !== 'true' && raw !== 'false') {
    console.warn(`${name} is not true or false ("${process.env[name]}"), falling back to ${defaultValue}`)
    return { value: defaultValue, source: 'default' }
  }
  return { value: raw === 'true', source: 'env' }
}

/** Falls back to `defaultValue` (with a logged warning) for an unset or invalid cron expression — `node-cron` accepts an optional seconds field, so this also validates the seconds-level schedule the real-API CI journey sets. */
function parseCronEnv(name: string, defaultValue: string): string {
  const raw = process.env[name]
  if (!raw)
    return defaultValue
  if (!cron.validate(raw)) {
    console.warn(`${name} is not a valid cron expression ("${raw}"), falling back to ${defaultValue}`)
    return defaultValue
  }
  return raw
}

/** The hosts and ranges a comma-separated list names, each entry that names neither dropped with a logged warning. */
function parseHostListEnv(name: string): string[] {
  const entries = (process.env[name] ?? '').split(',').map(entry => entry.trim()).filter(entry => entry !== '')
  entries
    .filter(entry => !isHostOrRange(entry))
    .forEach(entry => console.warn(`${name} lists "${entry}", which is not a host name, an IP address or a CIDR range, and it is ignored`))
  return entries.filter(isHostOrRange)
}

/** The Assistant's base URL from the environment; one that is not an absolute http or https URL is treated as unset, with a logged warning. */
function parseBaseUrlEnv(name: string): ParsedEnv<string | null> {
  const parsed = parseTextEnv(name)
  if (parsed.value !== null && !isSavableAssistantBaseUrl(parsed.value)) {
    console.warn(`${name} is not an absolute http or https URL ("${parsed.value}"), and it is ignored`)
    return { value: null, source: 'default' }
  }
  return parsed
}

export default () => {
  const lowBatteryPercent = parseIntEnv(SETTING_ENV_VARS.lowBatteryPercent, DEFAULT_LOW_BATTERY_PERCENT)
  const offlineMultiplier = parseIntEnv(SETTING_ENV_VARS.offlineMultiplier, DEFAULT_OFFLINE_MULTIPLIER)
  const fetchFailureThreshold = parseIntEnv(SETTING_ENV_VARS.fetchFailureThreshold, DEFAULT_FETCH_FAILURE_THRESHOLD)
  const alertReminderHours = parseIntEnv(SETTING_ENV_VARS.alertReminderHours, DEFAULT_ALERT_REMINDER_HOURS)
  const alertRetentionDays = parseIntEnv(SETTING_ENV_VARS.alertRetentionDays, DEFAULT_ALERT_RETENTION_DAYS)
  const deviceLogRetentionDays = parseIntEnv(SETTING_ENV_VARS.deviceLogRetentionDays, DEFAULT_DEVICE_LOG_RETENTION_DAYS)
  const mcpEnabled = parseBooleanEnv(BOOLEAN_SETTING_ENV_VARS.mcpEnabled, DEFAULT_MCP_ENABLED)
  const assistantBaseUrl = parseBaseUrlEnv(TEXT_SETTING_ENV_VARS.assistantBaseUrl)
  const assistantModel = parseTextEnv(TEXT_SETTING_ENV_VARS.assistantModel)
  const assistantApiKey = parseTextEnv(TEXT_SETTING_ENV_VARS.assistantApiKey)

  return {
    port: Number.parseInt(process.env[ENV_VARS.port] || '', 10) || 3000,
    api_url: process.env[ENV_VARS.apiUrl] || 'http://localhost:5173',
    admin_password: process.env[ENV_VARS.adminPassword] || undefined,
    demo_mode: process.env[ENV_VARS.demoMode] === 'true' || false,
    render_allowed_hosts: parseHostListEnv(ENV_VARS.renderAllowedHosts),
    database: {
      host: process.env[ENV_VARS.dbHost] || 'localhost',
      port: Number.parseInt(process.env[ENV_VARS.dbPort] || '5432', 10),
      database: process.env[ENV_VARS.dbName] || 'test',
      user: process.env[ENV_VARS.dbUser] || 'root',
      password: process.env[ENV_VARS.dbPassword] || 'root',
    },
    alerts: {
      appriseUrl: process.env[ENV_VARS.appriseUrl] || undefined,
      appriseKey: process.env[ENV_VARS.appriseKey] || 'kuroshiro',
      lowBatteryPercent: lowBatteryPercent.value,
      lowBatteryPercentSource: lowBatteryPercent.source,
      offlineMultiplier: offlineMultiplier.value,
      offlineMultiplierSource: offlineMultiplier.source,
      fetchFailureThreshold: fetchFailureThreshold.value,
      fetchFailureThresholdSource: fetchFailureThreshold.source,
      alertReminderHours: alertReminderHours.value,
      alertReminderHoursSource: alertReminderHours.source,
      sweepCron: parseCronEnv(ENV_VARS.alertSweepCron, DEFAULT_ALERT_SWEEP_CRON),
    },
    mcp: {
      enabled: mcpEnabled.value,
      enabledSource: mcpEnabled.source,
    },
    assistant: {
      assistantBaseUrl: assistantBaseUrl.value,
      assistantBaseUrlSource: assistantBaseUrl.source,
      assistantModel: assistantModel.value,
      assistantModelSource: assistantModel.source,
      assistantApiKey: assistantApiKey.value,
      assistantApiKeySource: assistantApiKey.source,
    },
    retention: {
      alertRetentionDays: alertRetentionDays.value,
      alertRetentionDaysSource: alertRetentionDays.source,
      deviceLogRetentionDays: deviceLogRetentionDays.value,
      deviceLogRetentionDaysSource: deviceLogRetentionDays.source,
    },
  }
}
