import { HttpStatus, Injectable } from '@nestjs/common';
import {
  MonthlyTaskWaiveKey,
  TaxInvoiceDirection,
  TransactionSourceType,
  UploadType,
} from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { ClosingMonthGuardService } from './closing-month-guard.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';

const TAX_INVOICE_SOURCE_TYPES: TransactionSourceType[] = [
  TransactionSourceType.TAX_INVOICE,
  TransactionSourceType.HOMETAX_EXCEL,
];

const WAIVE_SOURCE_TYPES: Record<
  MonthlyTaskWaiveKey,
  TransactionSourceType[]
> = {
  [MonthlyTaskWaiveKey.CARD_SALES_UPLOAD]: [
    TransactionSourceType.HOMETAX_CARD_SALES,
  ],
  [MonthlyTaskWaiveKey.CASH_RECEIPT_PURCHASE_UPLOAD]: [
    TransactionSourceType.CASH_RECEIPT,
  ],
  [MonthlyTaskWaiveKey.TAX_INVOICE_UPLOAD]: TAX_INVOICE_SOURCE_TYPES,
  [MonthlyTaskWaiveKey.TAX_INVOICE_PURCHASE_UPLOAD]: TAX_INVOICE_SOURCE_TYPES,
  [MonthlyTaskWaiveKey.TAX_INVOICE_SALES_UPLOAD]: TAX_INVOICE_SOURCE_TYPES,
};

const WAIVE_CONFLICT_MESSAGE: Record<MonthlyTaskWaiveKey, string> = {
  [MonthlyTaskWaiveKey.CARD_SALES_UPLOAD]:
    '이미 카드·현금 매출 자료가 있어 「없음」으로 처리할 수 없습니다',
  [MonthlyTaskWaiveKey.CASH_RECEIPT_PURCHASE_UPLOAD]:
    '이미 현금영수증 매입 자료가 있어 「없음」으로 처리할 수 없습니다',
  [MonthlyTaskWaiveKey.TAX_INVOICE_UPLOAD]:
    '이미 세금계산서 자료가 있어 「없음」으로 처리할 수 없습니다',
  [MonthlyTaskWaiveKey.TAX_INVOICE_PURCHASE_UPLOAD]:
    '이미 매입 세금계산서 자료가 있어 「없음」으로 처리할 수 없습니다',
  [MonthlyTaskWaiveKey.TAX_INVOICE_SALES_UPLOAD]:
    '이미 매출 세금계산서 자료가 있어 「없음」으로 처리할 수 없습니다',
};

@Injectable()
export class MonthlyTaskWaiveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly monthGuard: ClosingMonthGuardService,
  ) {}

  async isWaived(
    corporationId: string,
    year: number,
    month: number,
    taskKey: MonthlyTaskWaiveKey,
  ): Promise<boolean> {
    const row = await this.prisma.corporationMonthlyTaskWaive.findUnique({
      where: {
        corporationId_year_month_taskKey: {
          corporationId,
          year,
          month,
          taskKey,
        },
      },
    });
    return row != null;
  }

  private async isLegacyTaxInvoiceWaived(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<boolean> {
    return this.isWaived(
      corporationId,
      year,
      month,
      MonthlyTaskWaiveKey.TAX_INVOICE_UPLOAD,
    );
  }

  async isCardSalesWaived(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<boolean> {
    return this.isWaived(
      corporationId,
      year,
      month,
      MonthlyTaskWaiveKey.CARD_SALES_UPLOAD,
    );
  }

  async isTaxInvoicePurchaseWaived(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<boolean> {
    const [legacy, purchase] = await Promise.all([
      this.isLegacyTaxInvoiceWaived(corporationId, year, month),
      this.isWaived(
        corporationId,
        year,
        month,
        MonthlyTaskWaiveKey.TAX_INVOICE_PURCHASE_UPLOAD,
      ),
    ]);
    return legacy || purchase;
  }

  async isTaxInvoiceSalesWaived(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<boolean> {
    const [legacy, sales] = await Promise.all([
      this.isLegacyTaxInvoiceWaived(corporationId, year, month),
      this.isWaived(
        corporationId,
        year,
        month,
        MonthlyTaskWaiveKey.TAX_INVOICE_SALES_UPLOAD,
      ),
    ]);
    return legacy || sales;
  }

  async isCashReceiptPurchaseWaived(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<boolean> {
    return this.isWaived(
      corporationId,
      year,
      month,
      MonthlyTaskWaiveKey.CASH_RECEIPT_PURCHASE_UPLOAD,
    );
  }

  private monthDateRange(year: number, month: number) {
    return {
      gte: new Date(Date.UTC(year, month - 1, 1)),
      lt: new Date(Date.UTC(year, month, 1)),
    };
  }

  private taxInvoiceDirectionFilter(
    direction: TaxInvoiceDirection,
  ): object {
    if (direction === TaxInvoiceDirection.SALES) {
      return {
        sourceFile: { taxInvoiceDirection: TaxInvoiceDirection.SALES },
      };
    }
    return {
      OR: [
        { sourceFile: { taxInvoiceDirection: TaxInvoiceDirection.PURCHASE } },
        { sourceFile: { taxInvoiceDirection: null } },
        { sourceFile: { is: null } },
      ],
    };
  }

  private async hasTaxInvoiceInMonth(
    corporationId: string,
    year: number,
    month: number,
    direction: TaxInvoiceDirection,
  ): Promise<boolean> {
    const row = await this.prisma.transactionRaw.findFirst({
      where: {
        corporationId,
        sourceType: { in: TAX_INVOICE_SOURCE_TYPES },
        transactionDate: this.monthDateRange(year, month),
        ...this.taxInvoiceDirectionFilter(direction),
      },
      select: { id: true },
    });
    return row != null;
  }

  async waiveTask(
    corporationId: string,
    year: number,
    month: number,
    userId: string,
    taskKey: MonthlyTaskWaiveKey,
  ): Promise<{ waivedAt: string }> {
    await this.monthGuard.assertMonthOpen(corporationId, year, month);

    const sourceTypes = WAIVE_SOURCE_TYPES[taskKey];
    const hasUploaded = await this.prisma.transactionRaw.findFirst({
      where: {
        corporationId,
        sourceType: { in: sourceTypes },
        transactionDate: this.monthDateRange(year, month),
      },
      select: { id: true },
    });
    if (hasUploaded) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        WAIVE_CONFLICT_MESSAGE[taskKey],
        HttpStatus.CONFLICT,
      );
    }

    return this.upsertWaive(corporationId, year, month, userId, taskKey);
  }

  private async upsertWaive(
    corporationId: string,
    year: number,
    month: number,
    userId: string,
    taskKey: MonthlyTaskWaiveKey,
  ): Promise<{ waivedAt: string }> {
    const row = await this.prisma.corporationMonthlyTaskWaive.upsert({
      where: {
        corporationId_year_month_taskKey: {
          corporationId,
          year,
          month,
          taskKey,
        },
      },
      create: {
        corporationId,
        year,
        month,
        taskKey,
        waivedByUserId: userId,
      },
      update: {
        waivedAt: new Date(),
        waivedByUserId: userId,
      },
    });

    return { waivedAt: row.waivedAt.toISOString() };
  }

  async waiveCardSalesUpload(
    corporationId: string,
    year: number,
    month: number,
    userId: string,
  ): Promise<{ waivedAt: string }> {
    return this.waiveTask(
      corporationId,
      year,
      month,
      userId,
      MonthlyTaskWaiveKey.CARD_SALES_UPLOAD,
    );
  }

  async waiveTaxInvoicePurchaseUpload(
    corporationId: string,
    year: number,
    month: number,
    userId: string,
  ): Promise<{ waivedAt: string }> {
    await this.monthGuard.assertMonthOpen(corporationId, year, month);
    if (
      await this.hasTaxInvoiceInMonth(
        corporationId,
        year,
        month,
        TaxInvoiceDirection.PURCHASE,
      )
    ) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        WAIVE_CONFLICT_MESSAGE[MonthlyTaskWaiveKey.TAX_INVOICE_PURCHASE_UPLOAD],
        HttpStatus.CONFLICT,
      );
    }
    return this.upsertWaive(
      corporationId,
      year,
      month,
      userId,
      MonthlyTaskWaiveKey.TAX_INVOICE_PURCHASE_UPLOAD,
    );
  }

  async waiveTaxInvoiceSalesUpload(
    corporationId: string,
    year: number,
    month: number,
    userId: string,
  ): Promise<{ waivedAt: string }> {
    await this.monthGuard.assertMonthOpen(corporationId, year, month);
    if (
      await this.hasTaxInvoiceInMonth(
        corporationId,
        year,
        month,
        TaxInvoiceDirection.SALES,
      )
    ) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        WAIVE_CONFLICT_MESSAGE[MonthlyTaskWaiveKey.TAX_INVOICE_SALES_UPLOAD],
        HttpStatus.CONFLICT,
      );
    }
    return this.upsertWaive(
      corporationId,
      year,
      month,
      userId,
      MonthlyTaskWaiveKey.TAX_INVOICE_SALES_UPLOAD,
    );
  }

  async waiveCashReceiptPurchaseUpload(
    corporationId: string,
    year: number,
    month: number,
    userId: string,
  ): Promise<{ waivedAt: string }> {
    return this.waiveTask(
      corporationId,
      year,
      month,
      userId,
      MonthlyTaskWaiveKey.CASH_RECEIPT_PURCHASE_UPLOAD,
    );
  }

  async clearWaive(
    corporationId: string,
    year: number,
    month: number,
    taskKey: MonthlyTaskWaiveKey,
  ): Promise<void> {
    await this.prisma.corporationMonthlyTaskWaive.deleteMany({
      where: {
        corporationId,
        year,
        month,
        taskKey,
      },
    });
  }

  async clearCardSalesWaive(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<void> {
    await this.clearWaive(
      corporationId,
      year,
      month,
      MonthlyTaskWaiveKey.CARD_SALES_UPLOAD,
    );
  }

  private async resolveTaxInvoiceWaiveKey(
    uploadedFileId: string,
  ): Promise<MonthlyTaskWaiveKey> {
    const file = await this.prisma.uploadedFile.findUnique({
      where: { id: uploadedFileId },
      select: { taxInvoiceDirection: true },
    });
    return file?.taxInvoiceDirection === TaxInvoiceDirection.SALES
      ? MonthlyTaskWaiveKey.TAX_INVOICE_SALES_UPLOAD
      : MonthlyTaskWaiveKey.TAX_INVOICE_PURCHASE_UPLOAD;
  }

  /** 업로드 성공 시 해당 파일 거래가 속한 귀속월 waive 해제 */
  async clearWaiveForUpload(
    corporationId: string,
    uploadedFileId: string,
    uploadType: UploadType,
  ): Promise<void> {
    let taskKey: MonthlyTaskWaiveKey | null = null;
    if (uploadType === UploadType.HOMETAX_CARD_SALES) {
      taskKey = MonthlyTaskWaiveKey.CARD_SALES_UPLOAD;
    } else if (uploadType === UploadType.CASH_RECEIPT) {
      taskKey = MonthlyTaskWaiveKey.CASH_RECEIPT_PURCHASE_UPLOAD;
    } else if (
      uploadType === UploadType.HOMETAX_EXCEL ||
      uploadType === UploadType.TAX_INVOICE
    ) {
      taskKey = await this.resolveTaxInvoiceWaiveKey(uploadedFileId);
    }
    if (!taskKey) return;

    const rows = await this.prisma.transactionRaw.findMany({
      where: { corporationId, sourceFileId: uploadedFileId },
      select: { transactionDate: true },
      distinct: ['transactionDate'],
    });
    const seen = new Set<string>();
    for (const row of rows) {
      const d = row.transactionDate;
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth() + 1;
      const key = `${year}-${month}`;
      if (seen.has(key)) continue;
      seen.add(key);
      await this.clearWaive(corporationId, year, month, taskKey);
      if (
        taskKey === MonthlyTaskWaiveKey.TAX_INVOICE_PURCHASE_UPLOAD ||
        taskKey === MonthlyTaskWaiveKey.TAX_INVOICE_SALES_UPLOAD
      ) {
        await this.clearWaive(
          corporationId,
          year,
          month,
          MonthlyTaskWaiveKey.TAX_INVOICE_UPLOAD,
        );
      }
    }
  }

  async clearCardSalesWaiveForUpload(
    corporationId: string,
    uploadedFileId: string,
  ): Promise<void> {
    await this.clearWaiveForUpload(
      corporationId,
      uploadedFileId,
      UploadType.HOMETAX_CARD_SALES,
    );
  }
}
