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
} from '../ap-occurrence/business-number.util';
import {
  extractSalesRepresentativeFromRawPayload,
  extractSalesTradeNameFromRawPayload,
  resolveTradeNameForArRow,
} from '../ap-occurrence/hometax-trade-name.util';
import {
  VendorService,
  vendorSourceFromTransactionSource,
} from '../ap-occurrence/vendor.service';

const AR_UPLOAD_TYPES: UploadType[] = [
  UploadType.TAX_INVOICE,
  UploadType.HOMETAX_EXCEL,
];

const AR_SOURCE_TYPES: TransactionSourceType[] = [
  TransactionSourceType.TAX_INVOICE,
  TransactionSourceType.HOMETAX_EXCEL,
];

@Injectable()
export class ArOccurrenceIngestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vendorService: VendorService,
  ) {}

  /**
   * 매출 세금계산서: AR_OCCURRENCE + Vendor(공급받는자 사업자번호).
   */
  async classifyArOccurrenceForUpload(
    corporationId: string,
    uploadedFileId: string,
  ): Promise<{ updated: number; needReview: number }> {
    const uploadedFile = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadedFileId, corporationId },
      select: { uploadType: true, taxInvoiceDirection: true },
    });

    if (!uploadedFile || !AR_UPLOAD_TYPES.includes(uploadedFile.uploadType)) {
      return { updated: 0, needReview: 0 };
    }

    if (uploadedFile.taxInvoiceDirection !== TaxInvoiceDirection.SALES) {
      return { updated: 0, needReview: 0 };
    }

    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: uploadedFileId,
        sourceType: { in: AR_SOURCE_TYPES },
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
        payload['공급받는자사업자등록번호'] ??
        payload['수취인사업자등록번호'] ??
        payload['사업자등록번호'];
      let businessNumber = normalizeBusinessNumber(rawBn);

      const resolved = resolveTradeNameForArRow({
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
            processingKind: TransactionProcessingKind.AR_OCCURRENCE,
            status: TransactionStatus.NEED_REVIEW,
            vendorId: null,
          },
        });
        needReview += 1;
        updated += 1;
        continue;
      }

      const representativeName = extractSalesRepresentativeFromRawPayload(payload);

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
          extractSalesTradeNameFromRawPayload(payload)
        ) {
          const fixedName = extractSalesTradeNameFromRawPayload(payload)!;
          await tx.vendor.update({
            where: { id: vendor.id },
            data: { tradeName: fixedName },
          });
        }

        await tx.transactionRaw.update({
          where: { id: row.id },
          data: {
            processingKind: TransactionProcessingKind.AR_OCCURRENCE,
            vendorId: vendor.id,
          },
        });
      });

      updated += 1;
    }

    return { updated, needReview };
  }
}
