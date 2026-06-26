import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { PaymentStatementFilingService } from './payment-statement-filing.service';
import { EmployedIncomePaymentStatementService } from './employed-income-payment-statement.service';
import { MarkPaymentStatementFiledDto } from './dto/mark-payment-statement-filed.dto';
import { UpsertPaymentStatementLineDto } from './dto/upsert-payment-statement-line.dto';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';

class PaymentMonthQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;
}

class TaxYearQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  taxYear!: number;
}

@Controller('payment-statements')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class PaymentStatementFilingController {
  constructor(
    private readonly paymentStatementFilingService: PaymentStatementFilingService,
    private readonly employedIncomePaymentStatementService: EmployedIncomePaymentStatementService,
  ) {}

  @Get('employed-income')
  async getEmployedIncome(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: TaxYearQueryDto,
  ) {
    const data = await this.employedIncomePaymentStatementService.getForTaxYear(
      corporationId,
      user.id,
      query.taxYear,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('employed-income/:taxYear/prepare')
  async prepareEmployedIncome(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('taxYear') taxYear: string,
  ) {
    const data =
      await this.employedIncomePaymentStatementService.prepareForTaxYear(
        corporationId,
        user.id,
        Number(taxYear),
      );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('employed-income/:id/filed')
  async markEmployedIncomeFiled(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: MarkPaymentStatementFiledDto,
  ) {
    const data = await this.employedIncomePaymentStatementService.markFiled(
      corporationId,
      user.id,
      id,
      dto,
    );
    return { success: true, data, meta: {}, message: data.message };
  }

  @Get('current')
  async getCurrent(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.paymentStatementFilingService.getCurrent(
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('payment-month')
  async getForPaymentMonth(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: PaymentMonthQueryDto,
  ) {
    const data = await this.paymentStatementFilingService.getForPaymentMonth(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('lines')
  async upsertLine(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpsertPaymentStatementLineDto,
  ) {
    const data = await this.paymentStatementFilingService.upsertLine(
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/prepare')
  async prepare(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    const data = await this.paymentStatementFilingService.prepare(
      corporationId,
      user.id,
      id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/filed')
  async markFiled(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: MarkPaymentStatementFiledDto,
  ) {
    const data = await this.paymentStatementFilingService.markFiled(
      corporationId,
      user.id,
      id,
      dto,
    );
    return { success: true, data, meta: {}, message: data.message };
  }
}
