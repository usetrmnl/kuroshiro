import type { ToolSet } from 'ai'
import type { McpToolsService } from '../mcp/mcp-tools.service.js'
import { tool } from 'ai'
import { z } from 'zod'
import { pluginToolDefinitions } from '../mcp/plugin-tools.js'

/** What the stream carries for a render; the model is told only that it rendered. The browser sends it back as `{ render: 'image' }`, without the image. */
interface RenderedImage { render: 'image', image: string, mediaType: 'image/png' }
interface LiquidError { render: 'liquid-error', text: string }

/** A refusal reaches the model and the admin as the tool's error text. */
class ToolRefusal extends Error {}

/**
 * The six Plugin tools of the MCP Server, called in-process (ADR-0081): the same descriptions, schemas and
 * redaction. A render's PNG goes to the stream for the admin; the model is given text (`toModelOutput`).
 */
export function assistantTools(tools: McpToolsService) {
  return Object.fromEntries(pluginToolDefinitions(tools).map(({ name, description, inputSchema, run }) => [
    name,
    tool({
      description,
      inputSchema: z.object(inputSchema ?? {}),
      async execute(input: unknown) {
        const outcome = await run(input)
        switch (outcome.kind) {
          case 'json':
            return outcome.value
          case 'refusal':
            throw new ToolRefusal(JSON.stringify(outcome.value, null, 2))
          case 'failure':
            throw new ToolRefusal(outcome.text)
          case 'liquid-error':
            return { render: 'liquid-error', text: outcome.text } satisfies LiquidError
          case 'image':
            return { render: 'image', image: outcome.png.toString('base64'), mediaType: 'image/png' } satisfies RenderedImage
        }
      },
      toModelOutput({ output }) {
        const render = (output as { render?: unknown } | null)?.render
        if (render === 'liquid-error')
          return { type: 'error-text', value: (output as LiquidError).text }
        if (render === 'image')
          return { type: 'text', value: 'Rendered. The image is shown to the admin; it is not shown to you.' }
        return { type: 'json', value: output as never }
      },
    }),
  ])) as ToolSet
}
