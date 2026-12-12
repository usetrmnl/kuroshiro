import type { PluginDetail } from 'kuroshiro-shared'
import { CONFIGURATION_REDACTION_SENTINEL as SENTINEL } from 'kuroshiro-shared'
import { describe, expect, it } from 'vitest'
import { keepStoredFieldValues, keepStoredHeaders, redactPluginDetail } from '../mcp-redaction.js'

function detail(overrides: Partial<PluginDetail> = {}): PluginDetail {
  return {
    dataSources: [
      { id: 'ds-1', name: 'weather', mode: 'fetch', method: 'GET', url: 'https://example.com', headers: { Authorization: 'Bearer abc', Accept: 'application/json' } },
      { id: 'ds-2', name: 'static', mode: 'literal', method: null, url: null, headers: null },
    ],
    webhook: { token: 'tok-123', url: 'http://kuroshiro.local/api/webhook/tok-123', mergeStrategy: 'standard', streamLimit: null, payload: { a: 1 }, payloadReceivedAt: null },
    fieldValues: { api_key: { secret: true, set: true }, city: { secret: false, value: 'Oslo' } },
    ...overrides,
  } as unknown as PluginDetail
}

describe('redactPluginDetail', () => {
  it('answers every header value as the sentinel and keeps the header names', () => {
    const redacted = redactPluginDetail(detail())

    expect(redacted.dataSources[0]!.headers).toEqual({ Authorization: SENTINEL, Accept: SENTINEL })
    expect(redacted.dataSources[1]!.headers).toBeNull()
  })

  it('answers the Webhook Token as the sentinel, and so the Webhook URL', () => {
    const { webhook } = redactPluginDetail(detail())

    expect(webhook!.token).toBe(SENTINEL)
    expect(webhook!.url).toBe(`http://kuroshiro.local/api/webhook/${SENTINEL}`)
    expect(JSON.stringify(redactPluginDetail(detail()))).not.toContain('tok-123')
  })

  it('answers a password Field Value as the sentinel when one is stored, never its value', () => {
    const { fieldValues } = redactPluginDetail(detail())

    expect(fieldValues.api_key).toEqual({ secret: true, set: true, value: SENTINEL })
    expect(fieldValues.city).toEqual({ secret: false, value: 'Oslo' })
  })

  it('leaves a Poll-kind Plugin without a webhook as it was', () => {
    expect(redactPluginDetail(detail({ webhook: null })).webhook).toBeNull()
  })
})

describe('keepStoredHeaders', () => {
  const stored = [{ id: 'ds-1', headers: { Authorization: 'Bearer abc', Accept: 'text/plain' } }]

  it('puts the stored value back where the sentinel was written, by Data Source id and header name', () => {
    const [source] = keepStoredHeaders([{ id: 'ds-1', headers: { Authorization: SENTINEL, Accept: 'application/json' } }], stored)

    expect(source!.headers).toEqual({ Authorization: 'Bearer abc', Accept: 'application/json' })
  })

  it('drops a sentinel header it has nothing stored for', () => {
    const sources = keepStoredHeaders([{ headers: { Authorization: SENTINEL } }, { id: 'ds-1', headers: { Other: SENTINEL } }], stored)

    expect(sources[0]!.headers).toEqual({})
    expect(sources[1]!.headers).toEqual({})
  })

  it('leaves a Data Source without headers alone', () => {
    expect(keepStoredHeaders([{ id: 'ds-1' }], stored)).toEqual([{ id: 'ds-1' }])
  })
})

describe('keepStoredFieldValues', () => {
  it('leaves out a key written as the sentinel, so the stored value stays', () => {
    expect(keepStoredFieldValues({ api_key: SENTINEL, city: 'Rome', gone: null })).toEqual({ city: 'Rome', gone: null })
  })

  it('passes undefined through', () => {
    expect(keepStoredFieldValues(undefined)).toBeUndefined()
  })
})
