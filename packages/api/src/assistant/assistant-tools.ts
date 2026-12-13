import type { ToolSet } from 'ai'
import type { McpToolsService } from '../mcp/mcp-tools.service.js'
import { tool } from 'ai'
import { z } from 'zod'
import { pluginToolDefinitions } from '../mcp/plugin-tools.js'

/** What the stream carries for a render; the model is told only that it rendered. */
interface RenderedImage { image: string, mediaType: 'image/png' }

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
          case 'liquid-error':
            return { liquidError: outcome.text }
          case 'image':
            return { image: outcome.png.toString('base64'), mediaType: 'image/png' } satisfies RenderedImage
        }
      },
      toModelOutput({ output }) {
        if (output && typeof output === 'object' && 'liquidError' in output)
          return { type: 'error-text', value: String(output.liquidError) }
        if (output && typeof output === 'object' && 'image' in output && 'mediaType' in output)
          return { type: 'text', value: 'Rendered. The image is shown to the admin; it is not shown to you.' }
        return { type: 'json', value: output as never }
      },
    }),
  ])) as ToolSet
}
