import type { DevicePreviewInput } from 'kuroshiro-shared'

/** Every key `DevicePreviewInput` has; the compiler holds this list to the type, both ways. */
const KEYS: Record<keyof DevicePreviewInput, true> = { html: true, deviceModelName: true, paletteId: true, pluginId: true, dither: true, noScreenPadding: true, darkMode: true }

/**
 * Reads a device preview request as the API would (it whitelists the body, `forbidNonWhitelisted`): a key
 * `DevicePreviewInput` lacks throws, so the handler answers 500 and the draw fails the test.
 */
export async function readDevicePreviewBody(request: Request): Promise<DevicePreviewInput> {
  const body = await request.json() as Record<string, unknown>
  const extra = Object.keys(body).filter(key => !(key in KEYS))
  if (extra.length > 0)
    throw new Error(`property ${extra.join(', ')} should not exist`)
  return body as unknown as DevicePreviewInput
}
