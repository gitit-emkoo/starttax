import { ExecutionContext } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { SupabaseJwtService } from '../auth/supabase-jwt.service';
import { CorporationAccessService } from '../corporation/corporation-access.service';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { PrismaService } from '../prisma/prisma.service';
import { SupabaseAuthGuard } from './supabase-auth.guard';
import { CorporationGuard } from './corporation.guard';

function mockContext(headers: Record<string, string>, user?: { id: string }): ExecutionContext {
  const request = { headers, user, params: {}, query: {}, body: {} };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as ExecutionContext;
}

describe('SupabaseAuthGuard', () => {
  const jwtSecret = 'test-jwt-secret-for-guards-spec';
  let guard: SupabaseAuthGuard;
  let jwtService: SupabaseJwtService;
  let prisma: { user: { findUnique: jest.Mock } };

  beforeAll(async () => {
    process.env.SUPABASE_JWT_SECRET = jwtSecret;
    process.env.SUPABASE_URL = 'https://test.supabase.co';

    prisma = { user: { findUnique: jest.fn() } };

    const module: TestingModule = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true })],
      providers: [
        SupabaseJwtService,
        SupabaseAuthGuard,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    guard = module.get(SupabaseAuthGuard);
    jwtService = module.get(SupabaseJwtService);
  });

  it('Bearer 토큰 + DB 사용자 있으면 통과', async () => {
    const token = await jwtService.signTestToken('auth-sub-1', 'u@test.local');
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      authUserId: 'auth-sub-1',
      email: 'u@test.local',
    });

    const ctx = mockContext({ authorization: `Bearer ${token}` });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(ctx.switchToHttp().getRequest().user).toEqual({
      id: 'user-1',
      authUserId: 'auth-sub-1',
      email: 'u@test.local',
    });
  });

  it('토큰 없으면 UNAUTHORIZED', async () => {
    const ctx = mockContext({});
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });
  });

  it('잘못된 토큰이면 INVALID_TOKEN', async () => {
    const ctx = mockContext({ authorization: 'Bearer not-a-jwt' });
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: ErrorCodes.INVALID_TOKEN,
    });
  });

  it('유효 토큰이지만 앱 User 없으면 AUTH_USER_NOT_FOUND', async () => {
    const token = await jwtService.signTestToken('auth-missing');
    prisma.user.findUnique.mockResolvedValue(null);

    const ctx = mockContext({ authorization: `Bearer ${token}` });
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: ErrorCodes.AUTH_USER_NOT_FOUND,
    });
  });
});

describe('CorporationGuard', () => {
  let guard: CorporationGuard;
  let corporationAccess: { assertMember: jest.Mock };

  beforeEach(async () => {
    corporationAccess = { assertMember: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CorporationGuard,
        { provide: CorporationAccessService, useValue: corporationAccess },
      ],
    }).compile();

    guard = module.get(CorporationGuard);
  });

  it('멤버십 있으면 corporationId를 request에 설정', async () => {
    corporationAccess.assertMember.mockResolvedValue(undefined);
    const ctx = mockContext(
      { 'x-corporation-id': 'corp-1' },
      { id: 'user-1' },
    );

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(ctx.switchToHttp().getRequest().corporationId).toBe('corp-1');
    expect(corporationAccess.assertMember).toHaveBeenCalledWith('corp-1', 'user-1');
  });

  it('멤버십 없으면 FORBIDDEN_CORPORATION_ACCESS', async () => {
    corporationAccess.assertMember.mockRejectedValue(
      new AppException(
        ErrorCodes.FORBIDDEN_CORPORATION_ACCESS,
        '해당 법인에 대한 접근 권한이 없습니다.',
        403,
      ),
    );

    const ctx = mockContext(
      { 'x-corporation-id': 'corp-other' },
      { id: 'user-1' },
    );

    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN_CORPORATION_ACCESS,
    });
  });
});
