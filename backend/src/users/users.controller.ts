import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { SupabaseJwtOnlyGuard } from '../common/guards/supabase-jwt-only.guard';
import { CurrentJwtUser } from '../common/decorators/current-jwt-user.decorator';
import { VerifiedJwtUser } from '../common/types/verified-jwt-user.type';
import { BootstrapUserDto } from './dto/bootstrap-user.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /**
   * Supabase 로그인 후 최초 1회 호출 → users 테이블에 행 생성.
   * 이후 다른 API는 SupabaseAuthGuard (DB User 필요).
   */
  @Post('bootstrap')
  @UseGuards(SupabaseJwtOnlyGuard)
  async bootstrap(
    @CurrentJwtUser() jwtUser: VerifiedJwtUser,
    @Body() dto: BootstrapUserDto,
  ) {
    const { user, created } = await this.usersService.bootstrapFromJwt(
      jwtUser,
      dto.name,
    );
    return {
      success: true,
      data: {
        userId: user.id,
        authUserId: user.authUserId,
        email: user.email,
        name: user.name,
        created,
      },
      meta: {},
      message: created ? '사용자가 등록되었습니다.' : null,
    };
  }
}
