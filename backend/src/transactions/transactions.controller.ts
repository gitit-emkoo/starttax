import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TransactionStatus } from '@prisma/client';
import { TransactionsService } from './transactions.service';
import { ConfirmTransactionDto } from './dto/confirm-transaction.dto';
import { ConfirmClassificationDto } from './dto/confirm-classification.dto';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { AuthUser } from '../common/types/auth-user.type';

@Controller('transactions')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post()
  async create(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateTransactionDto,
  ) {
    const data = await this.transactionsService.create(
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get()
  async list(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query('status') status?: TransactionStatus,
  ) {
    const data = await this.transactionsService.findMany(
      corporationId,
      user.id,
      status,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get(':transactionId')
  async getOne(
    @Param('transactionId') transactionId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.transactionsService.findOne(
      transactionId,
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':transactionId/auto-classify')
  async autoClassify(
    @Param('transactionId') transactionId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.transactionsService.autoClassify(
      transactionId,
      corporationId,
      user.id,
    );
    return {
      success: true,
      data: {
        transactionStatus: result.transaction.status,
        suggestedAccountTitle: result.transaction.suggestedAccountTitle,
        suggestedVatStatus: result.transaction.suggestedVatStatus,
        auditId: result.auditId,
        reviewQuestionIds: result.reviewQuestionIds,
      },
      meta: {},
      message: null,
    };
  }

  @Post(':transactionId/confirm-classification')
  async confirmClassification(
    @Param('transactionId') transactionId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ConfirmClassificationDto,
  ) {
    const result = await this.transactionsService.confirmClassification(
      transactionId,
      corporationId,
      user.id,
      dto,
    );
    return {
      success: true,
      data: {
        transactionStatus: result.transaction.status,
        accountTitle: result.transaction.accountTitle,
        vatStatus: result.transaction.vatStatus,
      },
      meta: {},
      message: null,
    };
  }

  @Post(':transactionId/confirm')
  async confirm(
    @Param('transactionId') transactionId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ConfirmTransactionDto,
  ) {
    const result = await this.transactionsService.confirmTransaction(
      transactionId,
      corporationId,
      user.id,
      dto,
    );
    return {
      success: true,
      data: {
        transactionStatus: result.transaction.status,
        journalEntryId: result.journalEntry?.id ?? null,
        idempotent: result.idempotent,
      },
      meta: {},
      message: result.idempotent
        ? '이미 회계 처리된 거래입니다.'
        : null,
    };
  }
}
