import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { UsersService } from './users.service';
import { SupabaseJwtService } from '../common/auth/supabase-jwt.service';
import { PrismaService } from '../common/prisma/prisma.service';

describe('UsersService.bootstrapFromJwt', () => {
  const runId = Date.now().toString(36);
  let usersService: UsersService;
  let prisma: PrismaService;
  let jwtService: SupabaseJwtService;
  let authUserId: string;

  beforeAll(async () => {
    process.env.SUPABASE_JWT_SECRET = 'test-bootstrap-secret';
    process.env.SUPABASE_URL = 'https://test.supabase.co';

    const module: TestingModule = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true })],
      providers: [UsersService, SupabaseJwtService, PrismaService],
    }).compile();

    usersService = module.get(UsersService);
    prisma = module.get(PrismaService);
    jwtService = module.get(SupabaseJwtService);
    authUserId = `bootstrap-${runId}`;
  });

  afterAll(async () => {
    await prisma.user
      .deleteMany({ where: { authUserId: { startsWith: 'bootstrap-' } } })
      .catch(() => undefined);
    await prisma.$disconnect();
  });

  it('creates user on first bootstrap', async () => {
    const token = await jwtService.signTestToken(authUserId, `b-${runId}@test.local`);
    const verified = await jwtService.verifyAccessToken(token);

    const first = await usersService.bootstrapFromJwt(verified, '테스트');
    expect(first.created).toBe(true);
    expect(first.user.authUserId).toBe(authUserId);

    const second = await usersService.bootstrapFromJwt(verified);
    expect(second.created).toBe(false);
    expect(second.user.id).toBe(first.user.id);
  });
});
