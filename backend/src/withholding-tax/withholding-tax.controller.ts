import { Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { WithholdingTaxService } from './withholding-tax.service';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';

@Controller('withholding-tax')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class WithholdingTaxController {
  constructor(private readonly withholdingTaxService: WithholdingTaxService) {}

  @Get(':year/:month')
  async getFiling(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
  ) {
    const data = await this.withholdingTaxService.getFiling(
      corporationId,
      user.id,
      year,
      month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':year/:month/filed')
  async markFiled(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
  ) {
    const data = await this.withholdingTaxService.markFiled(
      corporationId,
      user.id,
      year,
      month,
    );
    return { success: true, data, meta: {}, message: null };
  }
}
