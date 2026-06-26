import { Injectable, Logger } from '@nestjs/common';
import {
  ParserJobStatus,
  Prisma,
  TransactionStatus,
  UploadStatus,
  UploadType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { ParserRegistryService } from '../../parsers/parser-registry.service';
import { ParserResult } from '../../parsers/types/parser-output.row';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { DuplicateUploadDetector } from '../duplicate/duplicate-upload.detector';
import { TransactionRawWriter } from '../writers/transaction-raw.writer';
import { ParserFailedRowWriter } from '../writers/parser-failed-row.writer';
import { buildParserAudit } from '../audit/parser-audit.builder';
import { ParserJobService } from './parser-job.service';
import { UploadAutoClassifyService } from './upload-auto-classify.service';
import { CardSettlementService } from '../../reconciliation/card-settlement/card-settlement.service';
import { CardSalesAccountingService } from '../../reconciliation/card-sales-occurrence/card-sales-accounting.service';
import { CardSalesOccurrenceIngestService } from '../../reconciliation/card-sales-occurrence/card-sales-occurrence-ingest.service';
import { ApOccurrenceIngestService } from '../../reconciliation/ap-occurrence/ap-occurrence-ingest.service';
import { ArOccurrenceIngestService } from '../../reconciliation/ar-occurrence/ar-occurrence-ingest.service';
import { ArSalesReviewService } from '../../reconciliation/ar-occurrence/ar-sales-review.service';
import { ApSettlementService } from '../../reconciliation/ap-settlement/ap-settlement.service';
import { ArSettlementService } from '../../reconciliation/ar-settlement/ar-settlement.service';
import { MonthlyTaskWaiveService } from '../../closing/monthly-task-waive.service';

@Injectable()
export class ParserJobProcessor {
  private readonly logger = new Logger(ParserJobProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SupabaseStorageService,
    private readonly parserRegistry: ParserRegistryService,
    private readonly duplicateDetector: DuplicateUploadDetector,
    private readonly transactionWriter: TransactionRawWriter,
    private readonly failedRowWriter: ParserFailedRowWriter,
    private readonly parserJobService: ParserJobService,
    private readonly uploadAutoClassify: UploadAutoClassifyService,
    private readonly cardSettlement: CardSettlementService,
    private readonly cardSalesIngest: CardSalesOccurrenceIngestService,
    private readonly cardSalesAccounting: CardSalesAccountingService,
    private readonly apOccurrenceIngest: ApOccurrenceIngestService,
    private readonly arOccurrenceIngest: ArOccurrenceIngestService,
    private readonly arSalesReview: ArSalesReviewService,
    private readonly apSettlement: ApSettlementService,
    private readonly arSettlement: ArSettlementService,
    private readonly monthlyTaskWaive: MonthlyTaskWaiveService,
  ) {}

  enqueue(jobId: string): void {
    setImmediate(() => {
      void this.process(jobId).catch((err) => {
        this.logger.error(`ParserJob ${jobId} failed: ${err}`);
      });
    });
  }

  async process(jobId: string): Promise<void> {
    const job = await this.prisma.parserJob.findUnique({
      where: { id: jobId },
      include: { uploadedFile: true },
    });

    if (!job?.uploadedFile) {
      return;
    }

    const file = job.uploadedFile;

    try {
      await this.parserJobService.markProcessing(jobId, file.id);

      const buffer = await this.storage.download(file.storagePath);
      const parseResult = this.parserRegistry.parse(
        file.uploadType,
        buffer,
        file.mimeType,
        file.originalFileName,
        file.id,
        file.taxInvoiceDirection,
      );

      await this.finalizeParseResult(jobId, file.id, file.corporationId, parseResult, {
        skipDuplicateCheck: file.forceSkipDuplicate,
      });
    } catch (error) {
      const details =
        error instanceof AppException
          ? (error.getResponse() as { error?: { details?: unknown } }).error
              ?.details ?? {}
          : {
              reason: error instanceof Error ? error.message : 'unknown',
            };

      const code =
        error instanceof AppException
          ? error.code
          : ErrorCodes.FILE_PARSE_FAILED;

      await this.parserJobService.markFailed(
        jobId,
        file.id,
        {
          code,
          message:
            error instanceof AppException
              ? (error.getResponse() as { error?: { message?: string } }).error
                  ?.message
              : '파일 처리 중 오류가 발생했습니다.',
          details,
        },
      );
    }
  }

  async finalizeParseResult(
    jobId: string,
    uploadedFileId: string,
    corporationId: string,
    parseResult: ParserResult,
    options: { skipDuplicateCheck: boolean },
  ): Promise<void> {
    const totalAmount = new Prisma.Decimal(parseResult.totalAmount);
    const fileUpdate = {
      periodKey: parseResult.periodKey,
      rowCount: parseResult.rowCount,
      totalAmount,
    };

    if (parseResult.summaryPayload && parseResult.rows.length === 0) {
      const fileMeta = await this.prisma.uploadedFile.findUniqueOrThrow({
        where: { id: uploadedFileId },
      });

      if (!options.skipDuplicateCheck) {
        const duplicate = await this.duplicateDetector.findExisting(
          corporationId,
          fileMeta.sourceType,
          parseResult.periodKey,
          0,
          new Prisma.Decimal(0),
          uploadedFileId,
        );
        if (duplicate) {
          await this.parserJobService.markDuplicate(
            jobId,
            uploadedFileId,
            duplicate.id,
            buildParserAudit(parseResult, { duplicateUploadCandidate: true }) as Prisma.InputJsonValue,
            fileUpdate,
          );
          return;
        }
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.filingValidationSummary.upsert({
          where: { uploadedFileId },
          create: {
            corporationId,
            uploadedFileId,
            sourceType: (
              await tx.uploadedFile.findUniqueOrThrow({ where: { id: uploadedFileId } })
            ).sourceType,
            summaryPayload: parseResult.summaryPayload as Prisma.InputJsonValue,
          },
          update: {
            summaryPayload: parseResult.summaryPayload as Prisma.InputJsonValue,
          },
        });

        await tx.uploadedFile.update({
          where: { id: uploadedFileId },
          data: { ...fileUpdate, uploadStatus: UploadStatus.COMPLETED },
        });

        await tx.parserJob.update({
          where: { id: jobId },
          data: {
            status: ParserJobStatus.COMPLETED,
            parsedRows: 0,
            failedRows: parseResult.failedRows.length,
            parserAudit: buildParserAudit(parseResult) as Prisma.InputJsonValue,
            completedAt: new Date(),
          },
        });

        await this.failedRowWriter.replaceForJob(
          jobId,
          corporationId,
          parseResult.failedRows,
          tx,
        );
      });
      return;
    }

    if (parseResult.rows.length === 0 && parseResult.failedRows.length > 0) {
      await this.parserJobService.markFailed(jobId, uploadedFileId, {
        code: ErrorCodes.FILE_PARSE_FAILED,
        message:
          '파일을 읽을 수 없습니다. 앱에서 안내한 방식으로 다시 다운로드해 업로드해주세요.',
        details: { failedRowCount: parseResult.failedRows.length },
      });
      await this.failedRowWriter.replaceForJob(
        jobId,
        corporationId,
        parseResult.failedRows,
      );
      return;
    }

    if (!options.skipDuplicateCheck) {
      const file = await this.prisma.uploadedFile.findUniqueOrThrow({
        where: { id: uploadedFileId },
      });
      const duplicate = await this.duplicateDetector.findExisting(
        corporationId,
        file.sourceType,
        parseResult.periodKey,
        parseResult.rowCount,
        totalAmount,
        uploadedFileId,
      );

      if (duplicate) {
        await this.parserJobService.markDuplicate(
          jobId,
          uploadedFileId,
          duplicate.id,
          buildParserAudit(parseResult, { duplicateUploadCandidate: true }) as Prisma.InputJsonValue,
          fileUpdate,
        );
        return;
      }
    }

    const jobStatus =
      parseResult.failedRows.length > 0
        ? ParserJobStatus.COMPLETED_WITH_ERRORS
        : ParserJobStatus.COMPLETED;

    await this.prisma.$transaction(async (tx) => {
      const created = await this.transactionWriter.createManyRaw(
        corporationId,
        parseResult.rows,
        tx,
      );

      await tx.parserJob.update({
        where: { id: jobId },
        data: {
          status: jobStatus,
          parsedRows: created,
          failedRows: parseResult.failedRows.length,
          parserAudit: buildParserAudit(parseResult) as Prisma.InputJsonValue,
          completedAt: new Date(),
        },
      });

      await tx.uploadedFile.update({
        where: { id: uploadedFileId },
        data: { ...fileUpdate, uploadStatus: UploadStatus.COMPLETED },
      });

      await this.failedRowWriter.replaceForJob(
        jobId,
        corporationId,
        parseResult.failedRows,
        tx,
      );
    });

    const file = await this.prisma.uploadedFile.findUniqueOrThrow({
      where: { id: uploadedFileId },
      select: { uploadedByUserId: true, uploadType: true },
    });

    if (file.uploadType === UploadType.BANK_CSV) {
      await this.cardSettlement.classifyBankTransactionsForUpload(
        corporationId,
        uploadedFileId,
      );
      await this.apSettlement.classifyApPaymentsForUpload(
        corporationId,
        uploadedFileId,
      );
    }

    if (file.uploadType === UploadType.HOMETAX_CARD_SALES) {
      await this.cardSalesIngest.classifyCardSalesForUpload(
        corporationId,
        uploadedFileId,
      );
      await this.cardSalesAccounting.confirmCardSalesForUpload(
        corporationId,
        uploadedFileId,
        file.uploadedByUserId,
      );
      await this.monthlyTaskWaive.clearWaiveForUpload(
        corporationId,
        uploadedFileId,
        UploadType.HOMETAX_CARD_SALES,
      );
      await this.uploadAutoClassify.triggerClosingForUpload(
        corporationId,
        uploadedFileId,
        file.uploadedByUserId,
      );
    } else if (
      file.uploadType === UploadType.TAX_INVOICE ||
      file.uploadType === UploadType.HOMETAX_EXCEL ||
      file.uploadType === UploadType.CASH_RECEIPT
    ) {
      await this.apOccurrenceIngest.classifyApOccurrenceForUpload(
        corporationId,
        uploadedFileId,
      );
      if (file.uploadType !== UploadType.CASH_RECEIPT) {
        await this.arOccurrenceIngest.classifyArOccurrenceForUpload(
          corporationId,
          uploadedFileId,
        );
        await this.arSalesReview.bootstrapSalesReviewForUpload(
          corporationId,
          uploadedFileId,
          file.uploadedByUserId,
        );
      }
    }

    const uploadedMeta = await this.prisma.uploadedFile.findUniqueOrThrow({
      where: { id: uploadedFileId },
      select: { taxInvoiceDirection: true },
    });

    if (file.uploadType === UploadType.HOMETAX_CARD_SALES) {
      // ingest·회계확정은 위에서 완료
    } else if (uploadedMeta.taxInvoiceDirection !== 'SALES') {
      await this.uploadAutoClassify.classifyRawForUpload(
        uploadedFileId,
        corporationId,
        file.uploadedByUserId,
      );
    } else {
      await this.uploadAutoClassify.triggerClosingForUpload(
        corporationId,
        uploadedFileId,
        file.uploadedByUserId,
      );
    }

    if (file.uploadType === UploadType.BANK_CSV) {
      await this.apSettlement.classifyApPaymentsForUpload(
        corporationId,
        uploadedFileId,
      );
      await this.arSettlement.classifyArCollectionsForUpload(
        corporationId,
        uploadedFileId,
      );
    }

    if (
      file.uploadType === UploadType.CASH_RECEIPT ||
      file.uploadType === UploadType.HOMETAX_EXCEL ||
      file.uploadType === UploadType.TAX_INVOICE
    ) {
      await this.monthlyTaskWaive.clearWaiveForUpload(
        corporationId,
        uploadedFileId,
        file.uploadType,
      );
    }
  }
}
