import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';

type ApiErrorCode = 'invalid_input' | 'job_not_found' | 'job_not_done' | 'job_failed' | 'shortus_key_missing'
  | 'shortus_quota_exhausted' | 'shortus_auth_failed' | 'llm_unavailable' | 'internal_error';

export class ApiError extends HttpException {
  constructor(status: number, code: ApiErrorCode, message: string, details?: Record<string, unknown>) {
    super({ error: { code, message, ...(details && { details }) } }, status);
  }
}

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    if (error instanceof ApiError) {
      response.status(error.getStatus()).json(error.getResponse());
      return;
    }

    const status = error instanceof HttpException ? error.getStatus() : 500;
    const clientError = status >= 400 && status < 500;
    response.status(status === 400 ? 422 : status).json({
      error: {
        code: clientError ? 'invalid_input' : 'internal_error',
        message: clientError ? '요청을 처리할 수 없습니다.' : '서버 오류가 발생했습니다.',
      },
    });
  }
}
