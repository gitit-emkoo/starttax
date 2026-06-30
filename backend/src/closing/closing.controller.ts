import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { ClosingReadinessService } from './closing-readiness.service';
import { MonthQueryDto } from './dto/month-query.dto';
import { ExpenseByAccountQueryDto } from './dto/expense-by-account-query.dto';
import { MonthlyTaskWaiveService } from './monthly-task-waive.service';

@Controller('closing')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class ClosingController {
  constructor(
    private readonly closingReadiness: ClosingReadinessService,
    private readonly monthlyTaskWaive: MonthlyTaskWaiveService,
  ) {}

  @Get('monthly-summary')
  async monthlySummary(
    @CorporationId() corporationId: string,
    @Query() query: MonthQueryDto,
  ) {
    const data = await this.closingReadiness.getMonthlySummary(
      corporationId,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('expense-by-account')
  async expenseByAccount(
    @CorporationId() corporationId: string,
    @Query() query: ExpenseByAccountQueryDto,
  ) {
    const data = await this.closingReadiness.getExpenseByAccount(
      corporationId,
      query.year,
      query.month,
      query.accountTitle,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('sales-by-account')
  async salesByAccount(
    @CorporationId() corporationId: string,
    @Query() query: ExpenseByAccountQueryDto,
  ) {
    const data = await this.closingReadiness.getSalesByAccount(
      corporationId,
      query.year,
      query.month,
      query.accountTitle,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('account-totals')
  async accountTotals(
    @CorporationId() corporationId: string,
    @Query() query: MonthQueryDto,
  ) {
    const data = await this.closingReadiness.getAccountTotals(
      corporationId,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('readiness')
  async getReadiness(
    @CorporationId() corporationId: string,
    @Query() query: MonthQueryDto,
  ) {
    const evaluation = await this.closingReadiness.evaluate(
      corporationId,
      query.year,
      query.month,
    );
    const data = {
      monthKey: evaluation.monthKey,
      readinessStatus: evaluation.readinessStatus,
      canCloseMonth: evaluation.canCloseMonth,
      reasons: evaluation.reasons.slice(0, 3),
      checks: evaluation.checks,
      transactionCounts: evaluation.transactionCounts,
      journalCounts: evaluation.journalCounts,
    };
    return { success: true, data, meta: {}, message: null };
  }

  @Post('readiness/evaluate')
  async evaluateReadiness(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MonthQueryDto,
  ) {
    const evaluation = await this.closingReadiness.evaluate(
      corporationId,
      query.year,
      query.month,
    );
    const record = await this.closingReadiness.persistEvaluation(
      corporationId,
      query.year,
      query.month,
      evaluation,
      { resolverUserId: user.id, recordRuleAudits: true },
    );
    const data = {
      monthKey: evaluation.monthKey,
      readinessStatus: evaluation.readinessStatus,
      canCloseMonth: evaluation.canCloseMonth,
      reasons: evaluation.reasons.slice(0, 3),
      checks: evaluation.checks,
      transactionCounts: evaluation.transactionCounts,
      journalCounts: evaluation.journalCounts,
      evaluatedAt: record.evaluatedAt?.toISOString() ?? null,
    };
    return { success: true, data, meta: {}, message: null };
  }

  @Post('month-close')
  async closeMonth(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MonthQueryDto,
  ) {
    const data = await this.closingReadiness.closeMonth(
      corporationId,
      query.year,
      query.month,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('month-reopen')
  async reopenMonth(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MonthQueryDto,
  ) {
    const data = await this.closingReadiness.reopenMonth(
      corporationId,
      query.year,
      query.month,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  /** docs/32 — 선택 항목 「카드·현금 매출 없음」 */
  @Post('card-sales-waive')
  async waiveCardSales(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MonthQueryDto,
  ) {
    const data = await this.monthlyTaskWaive.waiveCardSalesUpload(
      corporationId,
      query.year,
      query.month,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('tax-invoice-purchase-waive')
  async waiveTaxInvoicePurchase(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MonthQueryDto,
  ) {
    const data = await this.monthlyTaskWaive.waiveTaxInvoicePurchaseUpload(
      corporationId,
      query.year,
      query.month,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('tax-invoice-sales-waive')
  async waiveTaxInvoiceSales(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MonthQueryDto,
  ) {
    const data = await this.monthlyTaskWaive.waiveTaxInvoiceSalesUpload(
      corporationId,
      query.year,
      query.month,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('cash-receipt-purchase-waive')
  async waiveCashReceiptPurchase(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MonthQueryDto,
  ) {
    const data = await this.monthlyTaskWaive.waiveCashReceiptPurchaseUpload(
      corporationId,
      query.year,
      query.month,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }
}
