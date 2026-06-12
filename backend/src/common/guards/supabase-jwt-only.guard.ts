import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';
import { HttpStatus } from '@nestjs/common';
import { SupabaseJwtService } from '../auth/supabase-jwt.service';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { VerifiedJwtUser } from '../types/verified-jwt-user.type';

/**
 * JWT만 검증 (DB users 조회 없음). bootstrap 등 최초 가입용.
 */
@Injectable()
export class SupabaseJwtOnlyGuard implements CanActivate {
  constructor(private readonly supabaseJwt: SupabaseJwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { jwtUser?: VerifiedJwtUser }>();

    const authorization = request.headers.authorization;
    const match = authorization ? /^Bearer\s+(.+)$/i.exec(authorization) : null;
    const token = match?.[1]?.trim();

    if (!token) {
      throw new AppException(
        ErrorCodes.UNAUTHORIZED,
        '인증이 필요합니다.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const verified = await this.supabaseJwt.verifyAccessToken(token);
    request.jwtUser = verified;
    return true;
  }
}
