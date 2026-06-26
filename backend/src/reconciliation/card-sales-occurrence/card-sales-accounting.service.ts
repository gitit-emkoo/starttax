import { Injectable, Logger } from '@nestjs/common';
import {
  StateEntityType,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
  UploadType,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { JournalEntryService } from '../../accounting/journal-entry.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { StateMachineService } from '../../common/state-machine/state-machine.service';
import { PrismaService } from '../../common/prisma/prisma.service';

/** docs/32 §2 — 국세청 카드매출 자료 → 자동 회계확정 (발생 전표) */
@Injectable()
export class CardSalesAccountingService {
  private readonly logger = new Logger(CardSalesAccountingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: StateMachineService,
    private readonly journalEntryService: JournalEntryService,
  ) {}

  async confirmCardSalesForUpload(
    corporationId: string,
    uploadedFileId: string,
    actorUserId: string,
  ): Promise<{ confirmed: number; failed: number }> {
    const file = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadedFileId, corporationId },
      select: { uploadType: true },
    });

    if (!file || file.uploadType !== UploadType.HOMETAX_CARD_SALES) {
      return { confirmed: 0, failed: 0 };
    }

    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: uploadedFileId,
        sourceType: TransactionSourceType.HOMETAX_CARD_SALES,
        processingKind: TransactionProcessingKind.CARD_SALES_OCCURRENCE,
        status: TransactionStatus.NEED_REVIEW,
      },
    });

    let confirmed = 0;
    let failed = 0;

    for (const row of rows) {
      try {
        await this.confirmOne(corporationId, row.id, actorUserId);
        confirmed += 1;
      } catch (err) {
        failed += 1;
        this.logger.warn(
          `Card sales confirm failed tx=${row.id}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    return { confirmed, failed };
  }

  private async confirmOne(
    corporationId: string,
    transactionId: string,
    actorUserId: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const transaction = await tx.transactionRaw.findFirst({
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

      if (transaction.status === TransactionStatus.ACCOUNTING_CONFIRMED) {
        return;
      }

      if (transaction.status !== TransactionStatus.NEED_REVIEW) {
        throw new AppException(
          ErrorCodes.INVALID_STATE_TRANSITION,
          '회계 확정 가능한 상태가 아닙니다.',
          HttpStatus.CONFLICT,
          { transactionId, status: transaction.status },
        );
      }

      let current = await this.stateMachine.transition({
        entityType: StateEntityType.TRANSACTION_RAW,
        entityId: transactionId,
        corporationId,
        toStatus: TransactionStatus.USER_CONFIRMED,
        actorUserId,
        reason: 'card-sales:auto:user-confirmed',
        tx,
      });

      current = await this.stateMachine.transition({
        entityType: StateEntityType.TRANSACTION_RAW,
        entityId: transactionId,
        corporationId,
        toStatus: TransactionStatus.ACCOUNTING_PROCESSING,
        actorUserId,
        reason: 'card-sales:auto:processing',
        tx,
      });

      try {
        await this.journalEntryService.createForTransaction(tx, current.entity);
        await this.stateMachine.transition({
          entityType: StateEntityType.TRANSACTION_RAW,
          entityId: transactionId,
          corporationId,
          toStatus: TransactionStatus.ACCOUNTING_CONFIRMED,
          actorUserId,
          reason: 'card-sales:auto:confirmed',
          tx,
        });
        await this.journalEntryService.markConfirmed(tx, transactionId);
      } catch (error) {
        await this.journalEntryService.deleteDraftForTransaction(tx, transactionId);
        await this.stateMachine.transition({
          entityType: StateEntityType.TRANSACTION_RAW,
          entityId: transactionId,
          corporationId,
          toStatus: TransactionStatus.NEED_REVIEW,
          actorUserId,
          reason: 'card-sales:auto:failed',
          tx,
        });
        throw error;
      }
    });
  }
}
