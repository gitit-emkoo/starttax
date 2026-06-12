import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CorporationId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ corporationId?: string; headers: Record<string, string> }>();
    return (
      request.corporationId ??
      (request.headers['x-corporation-id'] as string)
    );
  },
);
