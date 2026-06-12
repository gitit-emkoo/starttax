import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { AppException } from './app.exception';
import { ErrorCodes } from './error-codes';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof AppException) {
      const body = exception.getResponse();
      response.status(exception.getStatus()).json(body);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();
      const message =
        typeof res === 'string'
          ? res
          : ((res as { message?: string | string[] }).message ?? '요청 처리 중 오류가 발생했습니다.');

      response.status(status).json({
        success: false,
        error: {
          code: ErrorCodes.VALIDATION_ERROR,
          message: Array.isArray(message) ? message.join(', ') : message,
          details: typeof res === 'object' && res !== null ? res : {},
        },
      });
      return;
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      success: false,
      error: {
        code: ErrorCodes.VALIDATION_ERROR,
        message: '서버 오류가 발생했습니다.',
        details: {
          ...(exception instanceof Error
            ? { name: exception.name, message: exception.message }
            : {}),
        },
      },
    });
  }
}
