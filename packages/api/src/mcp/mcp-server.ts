import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { McpToolsService } from './mcp-tools.service.js'
import type { ToolOutcome } from './plugin-tools.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { PLUGIN_TOOL_INSTRUCTIONS, pluginToolDefinitions } from './plugin-tools.js'

const json = (value: unknown) => JSON.stringify(value, null, 2)

/** An outcome as an MCP client reads it: the PNG as an image, a refusal or Liquid error as a tool error. */
function toCallToolResult(outcome: ToolOutcome): CallToolResult {
  switch (outcome.kind) {
    case 'json':
      return { content: [{ type: 'text', text: json(outcome.value) }] }
    case 'refusal':
      return { isError: true, content: [{ type: 'text', text: json(outcome.value) }] }
    case 'image':
      return { content: [{ type: 'image', data: outcome.png.toString('base64'), mimeType: 'image/png' }] }
    case 'liquid-error':
    case 'failure':
      return { isError: true, content: [{ type: 'text', text: outcome.text }] }
  }
}

/** One MCP server per request (stateless, ADR-0080): nothing is kept between calls. */
export function createMcpServer(tools: McpToolsService, version: string): McpServer {
  const server = new McpServer({ name: 'kuroshiro', version }, { instructions: PLUGIN_TOOL_INSTRUCTIONS })
  for (const { name, description, inputSchema, annotations, run } of pluginToolDefinitions(tools)) {
    server.registerTool(name, { description, ...(inputSchema && { inputSchema }), ...(annotations && { annotations }) }, (async (input: unknown) => toCallToolResult(await run(input))) as never)
  }
  return server
}
