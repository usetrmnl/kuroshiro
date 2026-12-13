export const ALERT_THRESHOLD_KEYS = ['lowBatteryPercent', 'offlineMultiplier', 'fetchFailureThreshold'] as const
export type AlertThresholdKey = typeof ALERT_THRESHOLD_KEYS[number]

// The Reminder Interval (ADR-0048), in hours: how long an Alert still active waits after its
// last announcement before it is reminded; 0 turns Reminders off.
export const ALERT_REMINDER_KEYS = ['alertReminderHours'] as const
export type AlertReminderKey = typeof ALERT_REMINDER_KEYS[number]

// The two Retention ages, in days; 0 disables pruning for that age.
export const RETENTION_AGE_KEYS = ['alertRetentionDays', 'deviceLogRetentionDays'] as const
export type RetentionAgeKey = typeof RETENTION_AGE_KEYS[number]

// Every numeric Setting: each resolves as override, else its environment variable, else the built-in default.
export const SETTING_KEYS = [...ALERT_THRESHOLD_KEYS, ...ALERT_REMINDER_KEYS, ...RETENTION_AGE_KEYS] as const
export type SettingKey = typeof SETTING_KEYS[number]

// Firmware Auto-Update (ADR-0029) is the first boolean Setting; unlike the numeric
// Settings it has no environment-variable fallback, only the built-in default.
// The MCP Server switch (ADR-0080) is the second, and the first with an environment-variable fallback.
export const BOOLEAN_SETTING_KEYS = ['firmwareAutoUpdate', 'mcpEnabled'] as const
export type BooleanSettingKey = typeof BOOLEAN_SETTING_KEYS[number]

// The environment variable a boolean Setting falls back to; `firmwareAutoUpdate` has none.
export const BOOLEAN_SETTING_ENV_VARS = { mcpEnabled: 'KUROSHIRO_MCP_ENABLED' } as const

// The environment variable each Setting falls back to when it has no saved override.
export const SETTING_ENV_VARS: Record<SettingKey, string> = {
  lowBatteryPercent: 'KUROSHIRO_ALERT_LOW_BATTERY_PERCENT',
  offlineMultiplier: 'KUROSHIRO_ALERT_OFFLINE_MULTIPLIER',
  fetchFailureThreshold: 'KUROSHIRO_ALERT_FETCH_FAILURES',
  alertReminderHours: 'KUROSHIRO_ALERT_REMINDER_HOURS',
  alertRetentionDays: 'KUROSHIRO_ALERT_RETENTION_DAYS',
  deviceLogRetentionDays: 'KUROSHIRO_DEVICE_LOG_RETENTION_DAYS',
}

// The Assistant's provider (ADR-0081): the first text Settings. Each falls back to its environment variable and
// has no built-in default, so one that is neither overridden nor set reads `null`. The API key is a secret:
// the admin API answers it as the Redaction Sentinel whenever one is in force, and a sentinel written back keeps the stored value.
export const TEXT_SETTING_KEYS = ['assistantBaseUrl', 'assistantModel', 'assistantApiKey'] as const
export type TextSettingKey = typeof TEXT_SETTING_KEYS[number]

export const TEXT_SETTING_ENV_VARS: Record<TextSettingKey, string> = {
  assistantBaseUrl: 'KUROSHIRO_ASSISTANT_BASE_URL',
  assistantModel: 'KUROSHIRO_ASSISTANT_MODEL',
  assistantApiKey: 'KUROSHIRO_ASSISTANT_API_KEY',
}

export const MAX_TEXT_SETTING_LENGTH = 2048

export interface SettingBounds {
  min: number
  max?: number
}

// Validated on save; environment-variable parsing itself stays as lenient as it was before Instance Settings.
// Shared so the UI's number fields carry the same min/max as the API's DTO decorators (ADR-0020) rather than
// hand-copying them and risking drift.
export const SETTING_BOUNDS: Record<SettingKey, SettingBounds> = {
  lowBatteryPercent: { min: 1, max: 100 },
  offlineMultiplier: { min: 2 },
  fetchFailureThreshold: { min: 1 },
  alertReminderHours: { min: 0 },
  alertRetentionDays: { min: 0 },
  deviceLogRetentionDays: { min: 0 },
}

export type FallbackSource = 'env' | 'default'

export interface InstanceSettingValue<T = number> {
  override: T | null
  value: T
  fallbackSource: FallbackSource
  fallbackValue: T
}

export interface InstanceSettingsResponse extends Record<SettingKey, InstanceSettingValue>, Record<BooleanSettingKey, InstanceSettingValue<boolean>>, Record<TextSettingKey, InstanceSettingValue<string | null>> {}

export type UpdateInstanceSettingsInput = Partial<Record<SettingKey, number | null>> & Partial<Record<BooleanSettingKey, boolean | null>> & Partial<Record<TextSettingKey, string | null>>

export interface InstanceLimits {
  imageUploadBytes: number
  firmwareUploadBytes: number
  archiveUploadBytes: number
  pluginImportBytes: number
  webhookBodyBytes: number
}

export interface InstanceFacts {
  version: string
  serverUrl: string
  serverUrlIsLoopback: boolean
  timezone: string
  demoMode: boolean
  /** Whether `KUROSHIRO_ADMIN_PASSWORD` is set: the admin UI and API ask for it. */
  adminPasswordSet: boolean
  /** Whether a base URL and a model are in force for the Assistant (ADR-0081): the admin UI shows its navigation entry from this. */
  assistantEnabled: boolean
  notifications: {
    configured: boolean
    appriseUrl: string | null
  }
  limits: InstanceLimits
}

/** The body of `POST /api/auth/login`. */
export interface SignInInput {
  password: string
}
