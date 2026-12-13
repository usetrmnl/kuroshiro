import type { ApiError, ApiErrorCode, ApiErrorField } from 'kuroshiro-shared'
import { imagePathOf } from 'kuroshiro-shared'
import { ref } from 'vue'
import { wordRefusal } from './refusalWording'

/** Set once the admin API has answered `sign-in-required`: the Instance has an admin password and the browser has not signed in to it. */
export const signInRequired = ref(false)

/**
 * The server answered and said no. `message` is the sentence the admin reads, worded from
 * `code`, so it can be shown as it is: by a notice, a save state or a confirmation.
 */
export class ApiRefusal extends Error {
  readonly statusCode: number
  readonly code: ApiErrorCode
  /** A validation refusal's problems, each with its dotted path into the request. */
  readonly fields: ApiErrorField[]
  readonly details: Record<string, unknown>

  constructor(refusal: ApiError) {
    super(wordRefusal(refusal))
    this.name = 'ApiRefusal'
    this.statusCode = refusal.statusCode
    this.code = refusal.code
    this.fields = refusal.fields ?? []
    this.details = refusal.details ?? {}
  }
}

/** No answer from Kuroshiro's server: the network failed, or something in between answered in its place. */
export class ServerUnreachable extends Error {
  constructor() {
    super('Kuroshiro\'s server is not answering.')
    this.name = 'ServerUnreachable'
  }
}

/** Whether the server refused, and with `code` when one is named. */
export function isRefusal(error: unknown, code?: ApiErrorCode): error is ApiRefusal {
  return error instanceof ApiRefusal && (code === undefined || error.code === code)
}

export function isUnreachable(error: unknown): error is ServerUnreachable {
  return error instanceof ServerUnreachable
}

/** The messages of a validation refusal by the path of their field; empty for any other failure. */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  return isRefusal(error)
    ? Object.fromEntries(error.fields.map(field => [field.path, field.message]))
    : {}
}

/** Every address is built from the document base, which carries the prefix the UI is served under. */
function underBase(path: string) {
  return new URL(path.replace(/^\/+/, ''), document.baseURI)
}

/** The usable address of an image path as a read model gives it: root-relative, with its version. */
export function imageUrl(imagePath: string) {
  return underBase(imagePath).href
}

/**
 * The usable address of an image a Device is pointed to. The server builds it on `KUROSHIRO_API_URL`,
 * which the admin may not reach, so only its path from `/screens/` on is kept.
 */
export function deviceImageUrl(address: string) {
  return imageUrl(imagePathOf(address))
}

type Query = Record<string, string | number | boolean | undefined>

function apiAddress(path: string, query: Query = {}) {
  const address = underBase(`api/${path}`)
  Object.entries(query)
    .filter(([, value]) => value !== undefined)
    .forEach(([key, value]) => address.searchParams.set(key, String(value)))
  return address
}

function isApiError(body: unknown): body is ApiError {
  return typeof body === 'object' && body !== null && 'code' in body && 'statusCode' in body
}

async function answerOf<T>(response: Response): Promise<T> {
  if (response.status === 204)
    return undefined as T
  const body: unknown = await response.json().catch(() => undefined)
  if (response.ok && body !== undefined)
    return body as T
  if (!isApiError(body))
    throw new ServerUnreachable()
  const refusal = new ApiRefusal(body)
  if (refusal.code === 'sign-in-required')
    signInRequired.value = true
  throw refusal
}

function sent(address: URL, init: RequestInit): Promise<Response> {
  return fetch(address, init).catch(() => {
    throw new ServerUnreachable()
  })
}

async function request<T>(address: URL, init: RequestInit): Promise<T> {
  return answerOf<T>(await sent(address, init))
}

/** Reads `GET /api/{path}`. Rejects with an `ApiRefusal` or a `ServerUnreachable`. */
export function apiGet<T>(path: string, query?: Query): Promise<T> {
  return request<T>(apiAddress(path, query), { headers: { Accept: 'application/json' } })
}

/** A file upload as a write's body, with any further fields alongside it. */
export function asUpload(file: File, fields: Record<string, string> = {}) {
  const upload = new FormData()
  Object.entries(fields).forEach(([key, value]) => upload.append(key, value))
  upload.append('file', file)
  return upload
}

type WriteMethod = 'POST' | 'PATCH' | 'PUT' | 'DELETE'

/**
 * Writes to `/api/{path}`. `body` is one of the shared `…Input` types, sent as JSON, or a
 * `FormData` for an upload. Answers the read model the server gives back, or nothing for a 204.
 */
export function apiSend<T = void>(method: WriteMethod, path: string, body?: object): Promise<T> {
  const headers = { Accept: 'application/json' }
  if (body === undefined || body instanceof FormData)
    return request<T>(apiAddress(path), { method, headers, body })
  return request<T>(apiAddress(path), {
    method,
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** Uploads to `/api/{path}` where the server answers an image and stores nothing: a preview. A refusal still comes in the error envelope. */
export async function apiSendForImage(method: WriteMethod, path: string, body: FormData): Promise<Blob> {
  const response = await sent(apiAddress(path), { method, body })
  return response.ok ? response.blob() : answerOf<Blob>(response)
}

/** As {@link apiSendForImage}, with a JSON body instead of a `FormData` upload, and the response's own headers alongside the image. */
export async function apiSendForImageWithHeaders(method: WriteMethod, path: string, body: object): Promise<{ blob: Blob, headers: Headers }> {
  const response = await sent(apiAddress(path), {
    method,
    headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return response.ok ? { blob: await response.blob(), headers: response.headers } : answerOf(response)
}

function isEventStream(headers: Headers) {
  return /^\s*text\/event-stream\b/i.test(headers.get('Content-Type') ?? '')
}

/** `body` as it arrives, where a connection that breaks under it is a `ServerUnreachable` unless `signal` aborted the request. */
function unreachableWhenBroken(body: ReadableStream<Uint8Array>, signal?: AbortSignal | null) {
  const reader = body.getReader()
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read().catch((error: unknown) => {
        throw signal?.aborted ? error : new ServerUnreachable()
      })
      if (done)
        controller.close()
      else
        controller.enqueue(value)
    },
    cancel: reason => reader.cancel(reason),
  })
}

/**
 * Sends to `/api/{path}` for an event stream that is read as it arrives. A refusal still comes in the error envelope,
 * and a request its `signal` aborted rejects as the browser rejects it, so the caller can tell a stop from a failure.
 * A 200 that is not an event stream, such as an auth proxy's sign-in page, is a `ServerUnreachable` as it is for
 * {@link apiGet}, and so is a connection that breaks while the answer is read.
 */
export async function apiSendForStream(path: string, init: RequestInit): Promise<Response> {
  const response = await fetch(apiAddress(path), init).catch((error: unknown) => {
    throw init.signal?.aborted ? error : new ServerUnreachable()
  })
  if (!response.ok)
    return answerOf<Response>(response)
  if (!isEventStream(response.headers) || !response.body)
    throw new ServerUnreachable()
  return new Response(unreachableWhenBroken(response.body, init.signal), response)
}

/** The name a `Content-Disposition: attachment` header gives the download, from its `filename*` or, absent that, its `filename`. */
function downloadName(headers: Headers): string {
  const disposition = headers.get('Content-Disposition') ?? ''
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]
  if (utf8)
    return decodeURIComponent(utf8)
  return /filename="([^"]*)"/.exec(disposition)?.[1] ?? ''
}

/**
 * How long an object URL outlives the click that saves it. Some browsers read the `Blob` only
 * after `click()` returns, and a URL revoked by then saves a failed or empty file.
 */
const OBJECT_URL_LIFETIME_MS = 40_000

function save(blob: Blob, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS)
}

/** Whether the server answered a file to save: every download of the API comes as a `Content-Disposition: attachment`. */
function isAttachment(headers: Headers) {
  return /^\s*attachment\b/i.test(headers.get('Content-Disposition') ?? '')
}

/**
 * Fetches what `GET /api/{path}` answers as a file, then has the browser save it from an
 * object URL under the name the server gives it. Rejects with an `ApiRefusal` or a
 * `ServerUnreachable`, without saving anything. A 200 that is not an attachment, such as an auth
 * proxy's sign-in page, is a `ServerUnreachable` as it is for {@link apiGet}.
 */
export async function apiDownloadChecked(path: string, query?: Query): Promise<void> {
  const response = await sent(apiAddress(path, query), {})
  if (!response.ok)
    return answerOf(response)
  if (!isAttachment(response.headers))
    throw new ServerUnreachable()
  save(await response.blob(), downloadName(response.headers))
}
