import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';
import { HttpStatus } from '@nestjs/common';
import { CorporationAccessService } from '../corporation/corporation-access.service';
import { extractCorporationId } from '../corporation/corporation-id.extractor';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { AuthUser } from '../types/auth-user.type';

@Injectable()
export class CorporationGuard implements CanActivate {
  constructor(private readonly corporationAccess: CorporationAccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser; corporationId?: string }>();

    const user = request.user;
    if (!user?.id) {
      throw new AppException(
        ErrorCodes.UNAUTHORIZED,
        '인증이 필요합니다.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const corporationId = extractCorporationId(request);
    if (!corporationId) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'corporation_id가 필요합니다. X-Corporation-Id 헤더를 확인해주세요.',
        HttpStatus.BAD_REQUEST,
        { field: 'corporationId' },
      );
    }

    await this.corporationAccess.assertMember(corporationId, user.id);
    request.corporationId = corporationId;
    return true;
  }
}
