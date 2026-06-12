import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';
import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SupabaseJwtService } from '../auth/supabase-jwt.service';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { AuthUser } from '../types/auth-user.type';

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(
    private readonly supabaseJwt: SupabaseJwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = this.extractBearerToken(request);

    if (!token) {
      throw new AppException(
        ErrorCodes.UNAUTHORIZED,
        '인증이 필요합니다.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const verified = await this.supabaseJwt.verifyAccessToken(token);

    const user = await this.prisma.user.findUnique({
      where: { authUserId: verified.authUserId },
    });

    if (!user) {
      throw new AppException(
        ErrorCodes.AUTH_USER_NOT_FOUND,
        '앱에 등록되지 않은 사용자입니다. 관리자에게 계정 연동을 요청해주세요.',
        HttpStatus.UNAUTHORIZED,
        { authUserId: verified.authUserId },
      );
    }

    request.user = {
      id: user.id,
      authUserId: user.authUserId,
      email: user.email,
    };

    return true;
  }

  private extractBearerToken(request: Request): string | null {
    const authorization = request.headers.authorization;
    if (!authorization) {
      return null;
    }
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    return match?.[1]?.trim() ?? null;
  }
}
