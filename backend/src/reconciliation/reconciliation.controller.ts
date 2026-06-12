import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { ReconciliationService } from './reconciliation.service';
import { CardSettlementMonthQueryDto } from './dto/card-settlement-month-query.dto';
import { PutCardSettlementAllocationsDto } from './dto/put-card-settlement-allocations.dto';
import { ConfirmCardSettlementDto } from './dto/confirm-card-settlement.dto';
import { MisclassifiedBankExpenseQueryDto } from './dto/misclassified-bank-expense-query.dto';

@Controller('reconciliation')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class ReconciliationController {
  constructor(private readonly reconciliation: ReconciliationService) {}

  @Get('card-settlements/candidates')
  async listCandidates(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: CardSettlementMonthQueryDto,
  ) {
    const data = await this.reconciliation.listCandidates(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('card-settlements/:paymentEventId/suggestion')
  async getSuggestion(
    @Param('paymentEventId') paymentEventId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reconciliation.getCardSettlementSuggestion(
      paymentEventId,
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('card-settlements/:paymentEventId/confirm')
  async confirm(
    @Param('paymentEventId') paymentEventId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ConfirmCardSettlementDto,
  ) {
    const data = await this.reconciliation.confirmCardSettlement(
      paymentEventId,
      corporationId,
      user.id,
      { acceptSuggestion: dto.acceptSuggestion },
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Put('card-settlements/:paymentEventId/allocations')
  async putAllocations(
    @Param('paymentEventId') paymentEventId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: PutCardSettlementAllocationsDto,
  ) {
    const data = await this.reconciliation.putAllocations(
      paymentEventId,
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('ap-payments/candidates')
  async listApCandidates(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: CardSettlementMonthQueryDto,
  ) {
    const data = await this.reconciliation.listApPaymentCandidates(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('ap-payments/:apPaymentEventId/confirm')
  async confirmApPayment(
    @Param('apPaymentEventId') apPaymentEventId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reconciliation.confirmApPayment(
      apPaymentEventId,
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('ar-collections/candidates')
  async listArCandidates(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: CardSettlementMonthQueryDto,
  ) {
    const data = await this.reconciliation.listArCollectionCandidates(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('ar-collections/:arCollectionEventId/confirm')
  async confirmArCollection(
    @Param('arCollectionEventId') arCollectionEventId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reconciliation.confirmArCollection(
      arCollectionEventId,
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('ar-receivable/balance')
  async arBalance(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reconciliation.getArReceivableBalance(
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('ar-advance-received/balance')
  async arAdvanceBalance(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reconciliation.getArAdvanceReceivedBalance(
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('ap-payable/balance')
  async apBalance(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reconciliation.getApPayableBalance(
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('card-payable/balance')
  async balance(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reconciliation.getCardPayableBalance(
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get('misclassified-bank-expenses')
  async listMisclassified(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MisclassifiedBankExpenseQueryDto,
  ) {
    const data = await this.reconciliation.listMisclassifiedBankExpenses(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('misclassified-bank-expenses/:transactionId/repair')
  async repairMisclassified(
    @Param('transactionId') transactionId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reconciliation.repairMisclassifiedBankExpense(
      transactionId,
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('misclassified-bank-expenses/batch-repair-proposal')
  async batchRepairProposal(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MisclassifiedBankExpenseQueryDto,
  ) {
    const data = await this.reconciliation.batchRepairMisclassifiedProposal(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('misclassified-bank-expenses/batch-repair/confirm')
  async batchRepairConfirm(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: MisclassifiedBankExpenseQueryDto,
  ) {
    const data = await this.reconciliation.batchRepairMisclassifiedConfirm(
      corporationId,
      user.id,
      query.year,
      query.month,
    );
    return { success: true, data, meta: {}, message: null };
  }
}
