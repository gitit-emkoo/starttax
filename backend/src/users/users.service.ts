import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { VerifiedJwtUser } from '../common/types/verified-jwt-user.type';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findByAuthUserId(authUserId: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { authUserId } });
  }

  async create(data: {
    authUserId: string;
    email: string;
    name?: string;
  }): Promise<User> {
    return this.prisma.user.create({ data });
  }

  /** Supabase 로그인 직후 앱 User 생성 (멱등) */
  async bootstrapFromJwt(
    jwtUser: VerifiedJwtUser,
    name?: string,
  ): Promise<{ user: User; created: boolean }> {
    const existing = await this.findByAuthUserId(jwtUser.authUserId);
    if (existing) {
      return { user: existing, created: false };
    }

    const email =
      jwtUser.email?.trim() ||
      `${jwtUser.authUserId}@users.supabase.starttex.local`;

    const user = await this.create({
      authUserId: jwtUser.authUserId,
      email,
      name,
    });

    return { user, created: true };
  }
}
