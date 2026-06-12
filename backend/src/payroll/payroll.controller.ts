import { Body, Controller, Get, Post, Put, Query, UseGuards } from '@nestjs/common';
import { PayrollJournalService } from './journal/payroll-journal.service';
import { PayrollService } from './payroll.service';
import { PutPayrollMonthlyDto } from './dto/put-payroll-monthly.dto';
import { InsurancePreviewDto } from './dto/insurance-preview.dto';
import { PayrollMonthQueryDto } from './dto/payroll-month-query.dto';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';

function parseOptionalMonthQuery(yearStr?: string, monthStr?: string) {
  if (yearStr == null || monthStr == null || yearStr === '' || monthStr === '') {
    return null;
  }
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }
  return { year, month };
}

@Controller('payroll')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class PayrollController {
  constructor(
    private readonly payrollService: PayrollService,
    private readonly payrollJournalService: PayrollJournalService,
  ) {}

  @Get('setup-status')
  async getSetupStatus(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.payrollService.getSetupStatus(corporationId, user.id);
    return { success: true, data, meta: {}, message: null };
  }

  @Post('snapshots/prepare')
  async prepareSnapshots(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: PayrollMonthQueryDto,
  ) {
    const data = await this.payrollService.prepareSnapshots(
      corporationId,
      user.id,
      body.year,
      body.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('snapshots')
  async getSnapshots(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: PayrollMonthQueryDto,
  ) {
    const data = await this.payrollService.getSnapshots(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Put('snapshots')
  async putSnapshots(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: PutPayrollMonthlyDto,
  ) {
    const data = await this.payrollService.putSnapshots(
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('snapshots/confirm')
  async confirmSnapshots(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: PayrollMonthQueryDto,
  ) {
    const data = await this.payrollService.confirmSnapshots(
      corporationId,
      user.id,
      body.year,
      body.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('snapshots/reopen')
  async reopenSnapshots(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: PayrollMonthQueryDto,
  ) {
    const data = await this.payrollService.reopenSnapshots(
      corporationId,
      user.id,
      body.year,
      body.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('month-status')
  async getMonthStatus(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: PayrollMonthQueryDto,
  ) {
    const data = await this.payrollService.getMonthStatus(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  /** 기초자료 화면 — 4대보험 계산 미리보기 (docs/28) */
  @Post('insurance-preview')
  async previewInsurance(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: InsurancePreviewDto,
  ) {
    const data = await this.payrollService.previewInsurance(
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }

  /** FILED 후 발생전표 조회 (docs/29 §5) */
  @Get('expense-journal')
  async getExpenseJournal(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: PayrollMonthQueryDto,
  ) {
    const data = await this.payrollJournalService.getExpenseJournal(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  /** 할일 3 — 발생전표 확정 */
  @Post('expense-journal/confirm')
  async confirmExpenseJournal(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: PayrollMonthQueryDto,
  ) {
    const data = await this.payrollJournalService.confirmExpenseJournal(
      corporationId,
      user.id,
      body.year,
      body.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  /** FILED 된 월별 급여대장 목록 (docs/29) */
  @Get('issued-ledgers')
  async listIssuedLedgers(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query('year') yearStr?: string,
    @Query('month') monthStr?: string,
  ) {
    const parsed = parseOptionalMonthQuery(yearStr, monthStr);
    if (parsed) {
      const data = await this.payrollService.getIssuedLedger(
        corporationId,
        user.id,
        parsed.year,
        parsed.month,
      );
      return { success: true, data, meta: {}, message: null };
    }
    const data = await this.payrollService.listIssuedLedgers(
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  /** @deprecated docs/24 — use GET /payroll/snapshots */
  @Get('monthly')
  async getMonthly(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: PayrollMonthQueryDto,
  ) {
    return this.getSnapshots(corporationId, user, query);
  }

  /** @deprecated docs/24 — use PUT /payroll/snapshots */
  @Put('monthly')
  async putMonthly(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: PutPayrollMonthlyDto,
  ) {
    return this.putSnapshots(corporationId, user, dto);
  }

  /** @deprecated docs/24 — use POST /payroll/snapshots/confirm */
  @Post('monthly/confirm')
  async confirmMonthly(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: PayrollMonthQueryDto,
  ) {
    return this.confirmSnapshots(corporationId, user, body);
  }

  /** @deprecated docs/24 — use POST /payroll/snapshots/reopen */
  @Post('monthly/reopen')
  async reopenMonthly(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: PayrollMonthQueryDto,
  ) {
    return this.reopenSnapshots(corporationId, user, body);
  }
}
