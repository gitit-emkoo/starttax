import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { VerifiedJwtUser } from '../types/verified-jwt-user.type';

export const CurrentJwtUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): VerifiedJwtUser => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ jwtUser: VerifiedJwtUser }>();
    return request.jwtUser;
  },
);
