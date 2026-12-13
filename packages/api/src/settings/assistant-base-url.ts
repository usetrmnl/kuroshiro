/** Whether `value` is an absolute `http` or `https` URL; a host without a dot (`http://ollama:11434/v1`) is one. */
function isAbsoluteHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string')
    return false
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  }
  catch {
    return false
  }
}

/** A base URL a Setting may hold: absolute http(s) once trimmed, or blank, which the service stores as unset. */
export function isSavableAssistantBaseUrl(value: unknown): boolean {
  return typeof value === 'string' && (value.trim() === '' || isAbsoluteHttpUrl(value.trim()))
}

export const ASSISTANT_BASE_URL_MESSAGE = 'assistantBaseUrl must be an absolute http or https URL, such as https://api.openai.com/v1'
