import { Injectable, Logger } from '@nestjs/common';
import {
  TaxInvoiceDirection,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TransactionsService } from '../../transactions/transactions.service';
import { ClosingReadinessService } from '../../closing/closing-readiness.service';

@Injectable()
export class UploadAutoClassifyService {
  private readonly logger = new Logger(UploadAutoClassifyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly transactionsService: TransactionsService,
    private readonly closingReadiness: ClosingReadinessService,
  ) {}

  /** 업로드로 생성된 RAW 거래 → 분류 + (검증 통과 시) 회계확정까지 */
  async classifyRawForUpload(
    uploadedFileId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<{ classified: number; failed: number }> {
    /** 통장 출금(EXPENSE_OCCURRENCE)은 AP/선지급 레일만 — 비용 자동분류 제외 (docs/17, docs/21) */
    const bankExpenseSkip = {
      NOT: {
        sourceType: TransactionSourceType.BANK_CSV,
        processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
      },
    };

    const baseWhere = {
      corporationId,
      ...bankExpenseSkip,
      processingKind: {
        in: [
          TransactionProcessingKind.EXPENSE_OCCURRENCE,
          TransactionProcessingKind.AP_OCCURRENCE,
          TransactionProcessingKind.AR_OCCURRENCE,
        ],
      },
    };

    const rawTransactions = await this.prisma.transactionRaw.findMany({
      where: {
        ...baseWhere,
        sourceFileId: uploadedFileId,
        status: TransactionStatus.RAW,
      },
      select: { id: true },
    });

    /** 룰 변경 후에도 예전 2지선다 질문이 남지 않도록 확인필요 건 재분류 */
    const staleReviewTransactions = await this.prisma.transactionRaw.findMany({
      where: {
        ...baseWhere,
        status: TransactionStatus.NEED_REVIEW,
        accountTitle: null,
      },
      select: { id: true },
      take: 200,
    });

    let classified = 0;
    let failed = 0;

    for (const { id } of [
      ...rawTransactions,
      ...staleReviewTransactions.filter(
        (s) => !rawTransactions.some((r) => r.id === s.id),
      ),
    ]) {
      try {
        await this.transactionsService.autoClassify(
          id,
          corporationId,
          actorUserId,
        );
        classified += 1;
      } catch (err) {
        failed += 1;
        this.logger.warn(
          `autoClassify failed tx=${id} upload=${uploadedFileId}: ${err}`,
        );
      }
    }

    await this.closingReadiness.triggerEvaluateForUpload(
      corporationId,
      uploadedFileId,
      actorUserId,
    );

    return { classified, failed };
  }

  async triggerClosingForUpload(
    corporationId: string,
    uploadedFileId: string,
    actorUserId: string,
  ): Promise<void> {
    await this.closingReadiness.triggerEvaluateForUpload(
      corporationId,
      uploadedFileId,
      actorUserId,
    );
  }

  async classifyRawForJob(
    jobId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<{ classified: number; failed: number }> {
    const job = await this.prisma.parserJob.findFirst({
      where: { id: jobId, corporationId },
      select: { uploadedFileId: true },
    });
    if (!job) {
      return { classified: 0, failed: 0 };
    }

    const file = await this.prisma.uploadedFile.findFirst({
      where: { id: job.uploadedFileId, corporationId },
      select: { taxInvoiceDirection: true },
    });
    if (file?.taxInvoiceDirection === TaxInvoiceDirection.SALES) {
      return { classified: 0, failed: 0 };
    }

    return this.classifyRawForUpload(
      job.uploadedFileId,
      corporationId,
      actorUserId,
    );
  }
}
