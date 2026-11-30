import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { LlmAuthService } from '../llm/auth/llm-auth.service';
import { ApiError } from './api-error';

function requireEmptyBody(body: unknown) {
  if (body === null || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length) {
    throw new ApiError(422, 'invalid_input', '빈 JSON 객체를 보내세요.');
  }
}

@Controller('settings/llm/:provider')
export class LlmSettingsController {
  constructor(private readonly auth: LlmAuthService) {}

  @Post('connect')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  connect(@Param('provider') provider: string, @Body() body: unknown) {
    requireEmptyBody(body);
    return this.auth.connect(provider);
  }

  @Get('connect')
  @Header('Cache-Control', 'no-store')
  session(@Param('provider') provider: string) {
    return this.auth.session(provider);
  }

  @Delete('connect')
  @HttpCode(204)
  cancel(@Param('provider') provider: string) {
    return this.auth.cancel(provider);
  }

  @Delete('connection')
  @HttpCode(204)
  disconnect(@Param('provider') provider: string) {
    return this.auth.disconnect(provider);
  }

  @Post('test')
  @HttpCode(200)
  test(@Param('provider') provider: string, @Body() body: unknown) {
    requireEmptyBody(body);
    return this.auth.test(provider);
  }
}
