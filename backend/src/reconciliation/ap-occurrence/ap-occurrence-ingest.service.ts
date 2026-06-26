import { Injectable } from '@nestjs/common';
import {
  TaxInvoiceDirection,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
  UploadType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  looksLikeBusinessNumberDisplay,
  normalizeBusinessNumber,
} from './business-number.util';
import {
  extractRepresentativeFromRawPayload,
  extractTradeNameFromRawPayload,
  resolveTradeNameForApRow,
} from './hometax-trade-name.util';
import {
  VendorService,
  vendorSourceFromTransactionSource,
} from './vendor.service';

const AP_UPLOAD_TYPES: UploadType[] = [
  UploadType.TAX_INVOICE,
  UploadType.HOMETAX_EXCEL,
  UploadType.CASH_RECEIPT,
];

const AP_SOURCE_TYPES: TransactionSourceType[] = [
  TransactionSourceType.TAX_INVOICE,
  TransactionSourceType.HOMETAX_EXCEL,
  TransactionSourceType.CASH_RECEIPT,
];

@Injectable()
export class ApOccurrenceIngestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vendorService: VendorService,
  ) {}

  /**
   * TAX_INVOICE / HOMETAX_EXCEL 파싱 직후:
   * AP_OCCURRENCE 설정, Vendor upsert/매칭, 사업자번호 없으면 NEED_REVIEW.
   */
  async classifyApOccurrenceForUpload(
    corporationId: string,
    uploadedFileId: string,
  ): Promise<{ updated: number; needReview: number }> {
    const uploadedFile = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadedFileId, corporationId },
      select: { uploadType: true, taxInvoiceDirection: true },
    });

    if (!uploadedFile || !AP_UPLOAD_TYPES.includes(uploadedFile.uploadType)) {
      return { updated: 0, needReview: 0 };
    }

    if (
      uploadedFile.uploadType !== UploadType.CASH_RECEIPT &&
      uploadedFile.taxInvoiceDirection === TaxInvoiceDirection.SALES
    ) {
      return { updated: 0, needReview: 0 };
    }

    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: uploadedFileId,
        sourceType: { in: AP_SOURCE_TYPES },
        status: {
          in: [TransactionStatus.RAW, TransactionStatus.NEED_REVIEW],
        },
      },
      select: {
        id: true,
        merchantName: true,
        sourceType: true,
        rawPayload: true,
      },
    });

    let updated = 0;
    let needReview = 0;

    for (const row of rows) {
      const payload = (row.rawPayload ?? {}) as Record<string, unknown>;
      const rawBn =
        payload.businessNumber ??
        payload['사업자등록번호'] ??
        payload['공급자사업자등록번호'] ??
        payload['사업자번호'];
      let businessNumber = normalizeBusinessNumber(rawBn);

      const resolved = resolveTradeNameForApRow({
        merchantCell: row.merchantName,
        businessNumberCell: rawBn != null ? String(rawBn) : undefined,
        rawPayload: payload,
      });
      let tradeName = resolved.tradeName;
      businessNumber = businessNumber ?? resolved.businessNumber;

      if (!businessNumber && looksLikeBusinessNumberDisplay(row.merchantName)) {
        businessNumber = normalizeBusinessNumber(row.merchantName);
      }

      if (tradeName !== row.merchantName && tradeName.trim()) {
        await this.prisma.transactionRaw.update({
          where: { id: row.id },
          data: { merchantName: tradeName },
        });
      }

      if (!businessNumber) {
        await this.prisma.transactionRaw.update({
          where: { id: row.id },
          data: {
            processingKind: TransactionProcessingKind.AP_OCCURRENCE,
            status: TransactionStatus.NEED_REVIEW,
            vendorId: null,
          },
        });
        needReview += 1;
        updated += 1;
        continue;
      }

      const representativeName = extractRepresentativeFromRawPayload(payload);

      await this.prisma.$transaction(async (tx) => {
        const vendor = await this.vendorService.upsertByBusinessNumber(tx, {
          corporationId,
          businessNumber,
          tradeName,
          representativeName,
          source: vendorSourceFromTransactionSource(row.sourceType),
        });

        if (
          looksLikeBusinessNumberDisplay(vendor.tradeName) &&
          extractTradeNameFromRawPayload(payload)
        ) {
          const fixedName = extractTradeNameFromRawPayload(payload)!;
          await tx.vendor.update({
            where: { id: vendor.id },
            data: { tradeName: fixedName },
          });
        }

        await tx.transactionRaw.update({
          where: { id: row.id },
          data: {
            processingKind: TransactionProcessingKind.AP_OCCURRENCE,
            vendorId: vendor.id,
          },
        });
      });

      updated += 1;
    }

    return { updated, needReview };
  }
}
