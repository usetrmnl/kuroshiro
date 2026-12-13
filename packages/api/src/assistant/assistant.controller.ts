import type { AssistantModelsResponse, AssistantTestResponse } from 'kuroshiro-shared'
import { Controller, Get, HttpCode, Post } from '@nestjs/common'
import { AssistantService } from './assistant.service.js'

/** The Assistant's provider checks (ADR-0081): both work on the saved Settings, so the key never travels back from the browser, and both answer 404 while the Assistant is off. */
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('models')
  async models(): Promise<AssistantModelsResponse> {
    return this.assistant.listModels()
  }

  @Post('test')
  @HttpCode(200)
  async test(): Promise<AssistantTestResponse> {
    return this.assistant.testConnection()
  }
}
