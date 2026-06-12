import { Injectable } from '@nestjs/common';
import {
  JournalEntry,
  StateEntityType,
  TransactionRaw,
  TransactionStatus,
} from '@prisma/client';
import { assertExpenseOccurrenceProcessingKind } from '../reconciliation/card-settlement/settlement-expense.guard';
import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { StateMachineService } from '../common/state-machine/state-machine.service';
import { JournalEntryService } from '../accounting/journal-entry.service';
import { ClassificationService } from '../accounting/classification/classification.service';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { ConfirmTransactionDto } from './dto/confirm-transaction.dto';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { ConfirmClassificationDto } from './dto/confirm-classification.dto';
import {
  AutoClassifyResult,
  ConfirmClassificationResult,
} from '../accounting/classification/classification.service';
import { ClosingReadinessService } from '../closing/closing-readiness.service';

export interface ConfirmTransactionResult {
  transaction: TransactionRaw;
  journalEntry: JournalEntry | null;
  idempotent: boolean;
}

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: StateMachineService,
    private readonly journalEntryService: JournalEntryService,
    private readonly classificationService: ClassificationService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly closingReadiness: ClosingReadinessService,
  ) {}

  async create(
    corporationId: string,
    actorUserId: string,
    dto: CreateTransactionDto,
  ): Promise<TransactionRaw> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    return this.prisma.transactionRaw.create({
      data: {
        corporationId,
        transactionDate: new Date(dto.transactionDate),
        merchantName: dto.merchantName,
        amount: dto.amount,
        vatAmount: dto.vatAmount,
        sourceType: dto.sourceType,
        status: TransactionStatus.RAW,
      },
    });
  }

  async findMany(
    corporationId: string,
    actorUserId: string,
    status?: TransactionStatus,
  ): Promise<TransactionRaw[]> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    return this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        ...(status ? { status } : {}),
      },
      orderBy: { transactionDate: 'desc' },
    });
  }

  async findOne(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<TransactionRaw> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const transaction = await this.prisma.transactionRaw.findFirst({
      where: { id: transactionId, corporationId },
    });
    if (!transaction) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '거래를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { transactionId },
      );
    }
    return transaction;
  }

  async autoClassify(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<AutoClassifyResult> {
    const result = await this.classificationService.autoClassify(
      transactionId,
      corporationId,
      actorUserId,
    );

    if (result.transaction.status !== TransactionStatus.USER_CONFIRMED) {
      return result;
    }

    try {
      const confirmed = await this.confirmTransaction(
        transactionId,
        corporationId,
        actorUserId,
        {},
      );
      return {
        ...result,
        transaction: confirmed.transaction,
      };
    } catch {
      const refreshed = await this.findOne(
        transactionId,
        corporationId,
        actorUserId,
      );
      void this.closingReadiness.triggerEvaluateForDate(
        corporationId,
        refreshed.transactionDate,
        actorUserId,
      );
      return {
        ...result,
        transaction: refreshed,
      };
    }
  }

  async confirmClassification(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
    dto: ConfirmClassificationDto,
  ): Promise<ConfirmClassificationResult> {
    return this.classificationService.confirmClassification(
      transactionId,
      corporationId,
      actorUserId,
      dto,
    );
  }

  async confirmTransaction(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
    dto: ConfirmTransactionDto,
  ): Promise<ConfirmTransactionResult> {
    try {
    const result = await this.prisma.$transaction(async (tx) => {
      await this.corporationAccess.assertMember(corporationId, actorUserId, tx);

      const transaction = await tx.transactionRaw.findFirst({
        where: { id: transactionId, corporationId },
      });

      if (!transaction) {
        throw new AppException(
          ErrorCodes.NOT_FOUND,
          '거래를 찾을 수 없습니다.',
          HttpStatus.NOT_FOUND,
          { transactionId, corporationId },
        );
      }

      assertExpenseOccurrenceProcessingKind(
        transaction.processingKind,
        transactionId,
      );

      if (transaction.status === TransactionStatus.ACCOUNTING_CONFIRMED) {
        const journalEntry = await tx.journalEntry.findUnique({
          where: { transactionId },
        });
        return {
          transaction,
          journalEntry,
          idempotent: true,
        };
      }

      this.assertConfirmAllowedStatus(transaction.status, transactionId);

      if (!transaction.accountTitle || !transaction.vatStatus) {
        throw new AppException(
          ErrorCodes.TRANSACTION_NOT_CONFIRMED,
          '분류 확정(confirm-classification) 후에만 회계 확정할 수 있습니다.',
          HttpStatus.CONFLICT,
          { transactionId },
        );
      }

      let current = transaction;

      if (current.status === TransactionStatus.USER_CONFIRMED) {
        const processing = await this.stateMachine.transition({
          entityType: StateEntityType.TRANSACTION_RAW,
          entityId: transactionId,
          corporationId,
          toStatus: TransactionStatus.ACCOUNTING_PROCESSING,
          actorUserId,
          reason: 'confirm:start',
          metadata: dto.selectedAnswer
            ? { selectedAnswer: dto.selectedAnswer }
            : undefined,
          tx,
        });
        current = processing.entity;
      }

      try {
        await this.journalEntryService.createForTransaction(tx, current);

        const confirmedTransition = await this.stateMachine.transition({
          entityType: StateEntityType.TRANSACTION_RAW,
          entityId: transactionId,
          corporationId,
          toStatus: TransactionStatus.ACCOUNTING_CONFIRMED,
          actorUserId,
          reason: 'confirm:journal_success',
          tx,
        });

        const journalEntry = await this.journalEntryService.markConfirmed(
          tx,
          transactionId,
        );

        return {
          transaction: confirmedTransition.entity,
          journalEntry,
          idempotent: false,
        };
      } catch (error) {
        const latest = await tx.transactionRaw.findUniqueOrThrow({
          where: { id: transactionId },
        });
        if (latest.status === TransactionStatus.ACCOUNTING_PROCESSING) {
          await this.journalEntryService.deleteDraftForTransaction(
            tx,
            transactionId,
          );
          const validationCode =
            error instanceof AppException
              ? (error.details?.validationCode as string | undefined) ??
                error.code
              : 'JOURNAL_CREATION_FAILED';
          await this.stateMachine.transition({
            entityType: StateEntityType.TRANSACTION_RAW,
            entityId: transactionId,
            corporationId,
            toStatus: TransactionStatus.NEED_REVIEW,
            actorUserId,
            reason: 'confirm:journal_validation_failed',
            metadata: {
              validationCode,
              message:
                error instanceof Error ? error.message : 'journal_creation_failed',
            },
            tx,
          });
        }

        if (error instanceof AppException) {
          throw error;
        }

        throw new AppException(
          ErrorCodes.JOURNAL_CREATION_FAILED,
          '전표 생성 중 오류가 발생했습니다. 거래 상태를 되돌렸습니다.',
          HttpStatus.UNPROCESSABLE_ENTITY,
          { transactionId },
        );
      }
    });

    void this.closingReadiness.triggerEvaluateForDate(
      corporationId,
      result.transaction.transactionDate,
      actorUserId,
    );

    return result;
    } catch (error) {
      const tx = await this.prisma.transactionRaw.findFirst({
        where: { id: transactionId, corporationId },
        select: { transactionDate: true },
      });
      if (tx) {
        void this.closingReadiness.triggerEvaluateForDate(
          corporationId,
          tx.transactionDate,
          actorUserId,
        );
      }
      throw error;
    }
  }

  private assertConfirmAllowedStatus(
    status: TransactionStatus,
    transactionId: string,
  ): void {
    if (status === TransactionStatus.RAW) {
      throw new AppException(
        ErrorCodes.INVALID_STATE_TRANSITION,
        '아직 자동분류되지 않은 거래입니다. auto-classify를 먼저 실행해주세요.',
        HttpStatus.CONFLICT,
        { transactionId, currentStatus: status },
      );
    }
    if (status === TransactionStatus.NEED_REVIEW) {
      throw new AppException(
        ErrorCodes.CLASSIFICATION_NOT_CONFIRMED,
        '분류 확정(confirm-classification)이 필요합니다.',
        HttpStatus.CONFLICT,
        { transactionId, currentStatus: status },
      );
    }
    if (
      status !== TransactionStatus.USER_CONFIRMED &&
      status !== TransactionStatus.ACCOUNTING_PROCESSING
    ) {
      throw new AppException(
        ErrorCodes.INVALID_STATE_TRANSITION,
        '회계 확정 가능한 상태의 거래가 아닙니다.',
        HttpStatus.CONFLICT,
        {
          transactionId,
          currentStatus: status,
          required: [
            TransactionStatus.USER_CONFIRMED,
            TransactionStatus.ACCOUNTING_PROCESSING,
          ],
        },
      );
    }
  }
}
