import type { PluginDetail } from 'kuroshiro-shared'
import { CONFIGURATION_REDACTION_SENTINEL } from 'kuroshiro-shared'

/** A password Field Value answered through the MCP Server: it reports that one is stored and shows the sentinel in its place. */
type McpFieldValue = PluginDetail['fieldValues'][string] | { secret: true, set: boolean, value: typeof CONFIGURATION_REDACTION_SENTINEL }

export type McpPluginDetail = Omit<PluginDetail, 'fieldValues'> & { fieldValues: Record<string, McpFieldValue> }

/**
 * A Plugin as an MCP client sees it (ADR-0080): what a client sends on goes to whichever provider the admin
 * uses, so Data Source header values, password Field Values and the Webhook Token (and the Webhook URL, which
 * carries it) are answered as the Redaction Sentinel. A sentinel written back keeps the stored value.
 */
export function redactPluginDetail(detail: PluginDetail): McpPluginDetail {
  const { webhook } = detail
  return {
    ...detail,
    dataSources: detail.dataSources.map(source => ({
      ...source,
      headers: source.headers && Object.fromEntries(Object.keys(source.headers).map(name => [name, CONFIGURATION_REDACTION_SENTINEL])),
    })),
    webhook: webhook && {
      ...webhook,
      token: CONFIGURATION_REDACTION_SENTINEL,
      url: webhook.token === '' ? webhook.url : webhook.url.split(webhook.token).join(CONFIGURATION_REDACTION_SENTINEL),
    },
    fieldValues: Object.fromEntries(Object.entries(detail.fieldValues).map(([keyname, read]) =>
      [keyname, read.secret && read.set ? { ...read, value: CONFIGURATION_REDACTION_SENTINEL } : read])),
  }
}

interface WithHeaders {
  id?: string
  headers?: Record<string, string>
}

/**
 * Replaces each header value written as the sentinel with the one stored for the same Data Source id and header
 * name. A sentinel with nothing stored behind it is dropped: the client never knew a value to write.
 */
export function keepStoredHeaders<T extends WithHeaders>(sources: T[], stored: Array<{ id: string, headers?: Record<string, string> | null }>): T[] {
  const storedById = new Map(stored.map(source => [source.id, source.headers ?? {}]))
  return sources.map((source) => {
    if (!source.headers)
      return source
    const kept = source.id ? storedById.get(source.id) ?? {} : {}
    const headers = Object.fromEntries(Object.entries(source.headers).flatMap(([name, value]): Array<[string, string]> => {
      if (value !== CONFIGURATION_REDACTION_SENTINEL)
        return [[name, value]]
      return name in kept ? [[name, kept[name]!]] : []
    }))
    return { ...source, headers }
  })
}

/** A Field Value written as the sentinel is left out of the write, and a key left out keeps its stored value. */
export function keepStoredFieldValues(fieldValues: Record<string, string | null> | undefined): Record<string, string | null> | undefined {
  return fieldValues && Object.fromEntries(Object.entries(fieldValues).filter(([, value]) => value !== CONFIGURATION_REDACTION_SENTINEL))
}
