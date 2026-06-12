import { Injectable } from '@nestjs/common';
import {
  GreyQuestionType,
  Prisma,
  StateEntityType,
  TaxInvoiceDirection,
  ReviewQuestionStatus,
  TransactionProcessingKind,
  TransactionStatus,
  UploadType,
  VatStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StateMachineService } from '../../common/state-machine/state-machine.service';
import { AR_SALES_SCOPE_PROMPT } from './ar-sales-review.rules';

const AR_REVIEW_UPLOAD_TYPES: UploadType[] = [
  UploadType.TAX_INVOICE,
  UploadType.HOMETAX_EXCEL,
];

@Injectable()
export class ArSalesReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: StateMachineService,
  ) {}

  /** 매출 세금계산서 업로드 직후: AR_OCCURRENCE → 확인필요 + 매출 범위 질문 */
  async bootstrapSalesReviewForUpload(
    corporationId: string,
    uploadedFileId: string,
    actorUserId: string,
  ): Promise<{ prepared: number }> {
    const file = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadedFileId, corporationId },
      select: { taxInvoiceDirection: true, uploadType: true },
    });

    if (
      !file ||
      !AR_REVIEW_UPLOAD_TYPES.includes(file.uploadType) ||
      file.taxInvoiceDirection !== TaxInvoiceDirection.SALES
    ) {
      return { prepared: 0 };
    }

    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: uploadedFileId,
        processingKind: TransactionProcessingKind.AR_OCCURRENCE,
        status: {
          in: [TransactionStatus.RAW, TransactionStatus.NEED_REVIEW],
        },
      },
      select: { id: true, status: true, vatAmount: true, rawPayload: true },
    });

    let prepared = 0;

    for (const row of rows) {
      await this.prisma.$transaction(async (tx) => {
        await tx.transactionReviewQuestion.deleteMany({
          where: { transactionId: row.id },
        });

        await tx.transactionReviewQuestion.create({
          data: {
            corporationId,
            transactionId: row.id,
            questionType: GreyQuestionType.AR_SALES_SCOPE,
            promptText: AR_SALES_SCOPE_PROMPT,
            status: ReviewQuestionStatus.PENDING,
          },
        });

        const payload = (row.rawPayload ?? {}) as Record<string, unknown>;
        await tx.transactionRaw.update({
          where: { id: row.id },
          data: {
            suggestedAccountTitle: '서비스매출',
            suggestedSubAccountTitle: '플랫폼매출',
            suggestedVatStatus: VatStatus.DEDUCTIBLE,
            rawPayload: {
              ...payload,
              __arClosingEligible: null,
            } as Prisma.InputJsonValue,
          },
        });

        if (row.status === TransactionStatus.RAW) {
          await this.stateMachine.transition({
            entityType: StateEntityType.TRANSACTION_RAW,
            entityId: row.id,
            corporationId,
            toStatus: TransactionStatus.NEED_REVIEW,
            actorUserId,
            reason: 'ar-sales-review-bootstrap',
            tx,
          });
        }
      });

      prepared += 1;
    }

    return { prepared };
  }
}
