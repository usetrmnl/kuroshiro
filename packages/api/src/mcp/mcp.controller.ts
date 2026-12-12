import type { Request, Response } from 'express'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { Controller, Delete, Get, HttpException, HttpStatus, NotFoundException, Post, Req, Res } from '@nestjs/common'
import { getApiVersion } from '../configuration/get-api-version.js'
import { InstanceSettingsService } from '../settings/instance-settings.service.js'
import { createMcpServer } from './mcp-server.js'
import { McpToolsService } from './mcp-tools.service.js'

/**
 * The MCP Server (ADR-0080), a route of the admin API like any other: the admin password and the
 * cross-site check apply to it. It answers 404 while the Instance Setting is off.
 */
@Controller('mcp')
export class McpController {
  constructor(
    private readonly settings: InstanceSettingsService,
    private readonly tools: McpToolsService,
  ) {}

  @Post()
  async handle(@Req() request: Request, @Res() response: Response): Promise<void> {
    await this.requireEnabled()
    // Stateless: a server and a transport per request, closed with it, so no session is kept between calls.
    const server = createMcpServer(this.tools, getApiVersion())
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    response.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(request, response, request.body)
  }

  /** Without a session there is no stream to open or end. */
  @Get()
  @Delete()
  async refuseStream(): Promise<never> {
    await this.requireEnabled()
    throw new HttpException('This MCP Server is stateless: send a POST.', HttpStatus.METHOD_NOT_ALLOWED)
  }

  private async requireEnabled(): Promise<void> {
    if (!await this.settings.resolveMcpEnabled())
      throw new NotFoundException()
  }
}
