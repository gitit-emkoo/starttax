import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CorporationsService } from './corporations.service';
import { CreateCorporationDto } from './dto/create-corporation.dto';
import { UpsertPaymentSetupDto } from './dto/upsert-payment-setup.dto';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { AuthUser } from '../common/types/auth-user.type';

/** 07 API: /companies */
@Controller('companies')
export class CompaniesController {
  constructor(private readonly corporationsService: CorporationsService) {}

  @Post()
  @UseGuards(SupabaseAuthGuard)
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCorporationDto,
  ) {
    const data = await this.corporationsService.createForUser(user.id, dto);
    return { success: true, data, meta: {}, message: null };
  }

  @Get('me')
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  async me(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const corp = await this.corporationsService.getMe(corporationId, user.id);
    return {
      success: true,
      data: {
        companyId: corp.id,
        companyName: corp.name,
        businessNumber: corp.businessNumber,
        closingStatus: corp.closingStatus,
        industryCode: corp.metaProfile?.mainIndustryCode ?? null,
      },
      meta: {},
      message: null,
    };
  }

  @Get('payment-setup')
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  async paymentSetup(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.corporationsService.getPaymentSetup(corporationId, user.id);
    return { success: true, data, meta: {}, message: null };
  }

  @Post('payment-setup')
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  async upsertPaymentSetup(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpsertPaymentSetupDto,
  ) {
    const data = await this.corporationsService.upsertPaymentSetup(
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }
}
