import type { Response } from 'express'
import type { AssistantModelsResponse, AssistantTestResponse } from 'kuroshiro-shared'
import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common'
import { AssistantService } from './assistant.service.js'

/** The Assistant's provider checks (ADR-0081): both work on the saved Settings, so the key never travels back from the browser. The test answers 404 while the Assistant is off, the model suggestions until a base URL is in force. */
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('models')
  async models(): Promise<AssistantModelsResponse> {
    return this.assistant.listModels()
  }

  /** One turn of the conversation, streamed in the AI SDK's UI message protocol: the one route whose body and answer are not types of `kuroshiro-shared` (ADR-0081). */
  @Post('chat')
  async chat(@Body() body: unknown, @Res() response: Response): Promise<void> {
    await this.assistant.streamTurn(body, response)
  }

  @Post('test')
  @HttpCode(200)
  async test(): Promise<AssistantTestResponse> {
    return this.assistant.testConnection()
  }
}
