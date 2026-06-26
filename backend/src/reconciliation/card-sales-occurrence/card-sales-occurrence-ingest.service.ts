import { Injectable } from '@nestjs/common';
import {
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
  UploadType,
  VatStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

const CARD_SALES_UPLOAD_TYPES: UploadType[] = [UploadType.HOMETAX_CARD_SALES];

const CARD_SALES_SOURCE_TYPES: TransactionSourceType[] = [
  TransactionSourceType.HOMETAX_CARD_SALES,
];

/** docs/32 §2 — 홈택스 카드매출 → CARD_SALES_OCCURRENCE */
@Injectable()
export class CardSalesOccurrenceIngestService {
  constructor(private readonly prisma: PrismaService) {}

  async classifyCardSalesForUpload(
    corporationId: string,
    uploadedFileId: string,
  ): Promise<{ updated: number }> {
    const uploadedFile = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadedFileId, corporationId },
      select: { uploadType: true },
    });

    if (
      !uploadedFile ||
      !CARD_SALES_UPLOAD_TYPES.includes(uploadedFile.uploadType)
    ) {
      return { updated: 0 };
    }

    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: uploadedFileId,
        sourceType: { in: CARD_SALES_SOURCE_TYPES },
        status: TransactionStatus.RAW,
      },
      select: { id: true },
    });

    if (rows.length === 0) {
      return { updated: 0 };
    }

    await this.prisma.transactionRaw.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: {
        processingKind: TransactionProcessingKind.CARD_SALES_OCCURRENCE,
        accountTitle: '매출',
        subAccountTitle: '서비스매출',
        vatStatus: VatStatus.DEDUCTIBLE,
        status: TransactionStatus.NEED_REVIEW,
      },
    });

    return { updated: rows.length };
  }
}
