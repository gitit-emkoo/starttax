import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CorporationCardType,
  ParserJob,
  ParserJobStatus,
  TaxInvoiceDirection,
  UploadStatus,
  UploadedFile,
  UploadType,
} from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { assertSupportedMime } from '../parsers/validation/mime-type.validator';
import { toSourceType } from '../parsers/upload-type.mapper';
import { SupabaseStorageService } from './storage/supabase-storage.service';
import { ParserJobProcessor } from './jobs/parser-job.processor';
import { UploadAutoClassifyService } from './jobs/upload-auto-classify.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { HttpStatus } from '@nestjs/common';
import { ClosingMonthGuardService } from '../closing/closing-month-guard.service';

export interface UploadAcceptedResult {
  uploadId: string;
  jobId: string;
}

@Injectable()
export class UploadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly storage: SupabaseStorageService,
    private readonly parserJobProcessor: ParserJobProcessor,
    private readonly uploadAutoClassify: UploadAutoClassifyService,
    private readonly config: ConfigService,
    private readonly closingMonthGuard: ClosingMonthGuardService,
  ) {}

  async autoClassifyForJob(
    jobId: string,
    corporationId: string,
    actorUserId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    return this.uploadAutoClassify.classifyRawForJob(
      jobId,
      corporationId,
      actorUserId,
    );
  }

  async acceptTransactionUpload(
    corporationId: string,
    actorUserId: string,
    uploadType: UploadType,
    file: Express.Multer.File,
    corporationBankAccountId?: string,
    corporationPaymentCardId?: string,
    taxInvoiceDirection?: TaxInvoiceDirection,
  ): Promise<UploadAcceptedResult> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.closingMonthGuard.assertActiveLedgerMonthOpen(corporationId);

    const mimeType = file.mimetype || 'application/octet-stream';
    assertSupportedMime(uploadType, mimeType, file.originalname);

    const bankAccountId = await this.resolveBankAccountForUpload(
      corporationId,
      uploadType,
      corporationBankAccountId,
    );
    const paymentCardId = await this.resolvePaymentCardForUpload(
      corporationId,
      uploadType,
      corporationPaymentCardId,
    );

    const sourceType = toSourceType(uploadType);
    const uploadId = await this.prisma.$transaction(async (tx) => {
      const uploaded = await tx.uploadedFile.create({
        data: {
          corporationId,
          uploadedByUserId: actorUserId,
          sourceType,
          uploadType,
          corporationBankAccountId: bankAccountId,
          corporationPaymentCardId: paymentCardId,
          taxInvoiceDirection:
            uploadType === UploadType.HOMETAX_EXCEL ||
            uploadType === UploadType.TAX_INVOICE
              ? (taxInvoiceDirection ?? TaxInvoiceDirection.PURCHASE)
              : null,
          storagePath: 'pending',
          originalFileName: file.originalname,
          mimeType,
          fileSize: file.size,
          uploadStatus: UploadStatus.UPLOADED,
        },
      });

      const storagePath = this.buildStoragePath(
        corporationId,
        uploaded.id,
        file.originalname,
      );

      await tx.uploadedFile.update({
        where: { id: uploaded.id },
        data: { storagePath },
      });

      await tx.parserJob.create({
        data: {
          uploadedFileId: uploaded.id,
          corporationId,
          status: ParserJobStatus.PENDING,
        },
      });

      return uploaded.id;
    });

    const uploadedFile = await this.prisma.uploadedFile.findUniqueOrThrow({
      where: { id: uploadId },
      include: { parserJobs: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    const storagePath = uploadedFile.storagePath;
    await this.storage.upload(storagePath, file.buffer, mimeType);

    await this.prisma.uploadedFile.update({
      where: { id: uploadId },
      data: { uploadStatus: UploadStatus.UPLOADED },
    });

    const jobId = uploadedFile.parserJobs[0]!.id;
    if (this.config.get<string>('NODE_ENV') !== 'test') {
      this.parserJobProcessor.enqueue(jobId);
    }

    return { uploadId, jobId };
  }

  async getJobStatus(
    jobId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<{
    job: ParserJob;
    uploadedFile: UploadedFile;
  }> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const job = await this.prisma.parserJob.findFirst({
      where: { id: jobId, corporationId },
      include: {
        uploadedFile: true,
        failedRowRecords: { orderBy: { rowNumber: 'asc' } },
      },
    });

    if (!job) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '업로드 작업을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { jobId },
      );
    }

    return { job, uploadedFile: job.uploadedFile };
  }

  private async resolveBankAccountForUpload(
    corporationId: string,
    uploadType: UploadType,
    corporationBankAccountId?: string,
  ): Promise<string | undefined> {
    if (uploadType !== UploadType.BANK_CSV) {
      return undefined;
    }

    if (!corporationBankAccountId?.trim()) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '통장 업로드 시 corporation_bank_account_id가 필요합니다.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const account = await this.prisma.corporationBankAccount.findFirst({
      where: {
        id: corporationBankAccountId.trim(),
        corporationId,
        isActive: true,
      },
    });

    if (!account) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '등록된 통장을 찾을 수 없습니다. 결제 수단 설정에서 통장을 먼저 등록해주세요.',
        HttpStatus.NOT_FOUND,
        { corporationBankAccountId },
      );
    }

    return account.id;
  }

  private async resolvePaymentCardForUpload(
    corporationId: string,
    uploadType: UploadType,
    corporationPaymentCardId?: string,
  ): Promise<string | undefined> {
    if (uploadType !== UploadType.CARD_CSV) {
      return undefined;
    }

    const creditCards = await this.prisma.corporationPaymentCard.findMany({
      where: {
        corporationId,
        cardType: CorporationCardType.CREDIT,
        isActive: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    if (creditCards.length === 0) {
      return undefined;
    }

    if (creditCards.length === 1) {
      return creditCards[0]!.id;
    }

    if (!corporationPaymentCardId?.trim()) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '카드가 2장 이상일 때 corporation_payment_card_id가 필요합니다.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const card = creditCards.find((c) => c.id === corporationPaymentCardId.trim());
    if (!card) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '등록된 법인카드를 찾을 수 없습니다. 결제 수단 설정에서 카드를 먼저 등록해주세요.',
        HttpStatus.NOT_FOUND,
        { corporationPaymentCardId },
      );
    }

    return card.id;
  }

  private buildStoragePath(
    corporationId: string,
    uploadId: string,
    originalFileName: string,
  ): string {
    const safeName = originalFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `corporations/${corporationId}/uploads/${uploadId}/${safeName}`;
  }
}
