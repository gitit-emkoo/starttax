import { Injectable } from '@nestjs/common';
import {
  DuplicateResolution,
  ParserJobStatus,
  Prisma,
  TransactionStatus,
  UploadStatus,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CorporationAccessService } from '../../common/corporation/corporation-access.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { ParserJobProcessor } from '../jobs/parser-job.processor';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class DuplicateResolutionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly parserJobProcessor: ParserJobProcessor,
    private readonly config: ConfigService,
  ) {}

  async getCandidate(
    uploadId: string,
    corporationId: string,
    actorUserId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const upload = await this.loadDuplicateUpload(uploadId, corporationId);
    const job = upload.parserJobs[0];
    if (!job?.duplicateOfUploadId) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '중복 후보 상태가 아닙니다.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const existing = await this.prisma.uploadedFile.findFirst({
      where: { id: job.duplicateOfUploadId, corporationId },
      include: {
        parserJobs: { orderBy: { createdAt: 'desc' }, take: 1 },
        _count: { select: { transactions: true } },
      },
    });

    return {
      newUpload: this.summarizeUpload(upload),
      existingUpload: existing ? this.summarizeUpload(existing) : null,
      choices: [
        DuplicateResolution.KEEP_EXISTING,
        DuplicateResolution.REPLACE_WITH_NEW,
        DuplicateResolution.KEEP_BOTH,
      ],
    };
  }

  async resolve(
    uploadId: string,
    corporationId: string,
    actorUserId: string,
    resolution: DuplicateResolution,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const upload = await this.loadDuplicateUpload(uploadId, corporationId);
    if (upload.duplicateResolvedAt) {
      throw new AppException(
        ErrorCodes.DUPLICATE_ALREADY_RESOLVED,
        '이미 처리된 중복 업로드입니다.',
        HttpStatus.CONFLICT,
        { uploadId },
      );
    }

    const job = upload.parserJobs[0]!;
    const existingId = job.duplicateOfUploadId!;

    switch (resolution) {
      case DuplicateResolution.KEEP_EXISTING:
        return this.keepExisting(upload.id, job.id, existingId, resolution);
      case DuplicateResolution.REPLACE_WITH_NEW:
        return this.replaceWithNew(upload.id, job.id, existingId, resolution);
      case DuplicateResolution.KEEP_BOTH:
        return this.keepBoth(upload.id, job.id, resolution);
      default:
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          '지원하지 않는 resolution입니다.',
          HttpStatus.BAD_REQUEST,
        );
    }
  }

  private async keepExisting(
    newUploadId: string,
    jobId: string,
    existingId: string,
    resolution: DuplicateResolution,
  ) {
    await this.prisma.$transaction([
      this.prisma.uploadedFile.update({
        where: { id: newUploadId },
        data: {
          uploadStatus: UploadStatus.ARCHIVED,
          duplicateResolution: resolution,
          duplicateResolvedAt: new Date(),
        },
      }),
      this.prisma.parserJob.update({
        where: { id: jobId },
        data: {
          status: ParserJobStatus.COMPLETED,
          parsedRows: 0,
          parserAudit: {
            duplicateResolved: resolution,
            action: 'discarded_new_upload',
          },
          completedAt: new Date(),
        },
      }),
    ]);

    return {
      resolution,
      newUploadId,
      keptUploadId: existingId,
      message: '기존 파일을 유지하고 새 업로드는 보관 처리했습니다.',
    };
  }

  /**
   * REPLACE_WITH_NEW 정책:
   * - 기존 UploadedFile → REPLACED (replacedByUploadId = 신규)
   * - 기존 RAW TransactionRaw만 삭제 (확정·검토 중 거래는 유지)
   * - 신규 파일 forceSkipDuplicate 후 파서 재실행 → TransactionRaw 신규 생성
   */
  private async replaceWithNew(
    newUploadId: string,
    jobId: string,
    existingId: string,
    resolution: DuplicateResolution,
  ) {
    await this.prisma.$transaction([
      this.prisma.transactionRaw.deleteMany({
        where: {
          sourceFileId: existingId,
          status: TransactionStatus.RAW,
        },
      }),
      this.prisma.uploadedFile.update({
        where: { id: existingId },
        data: {
          uploadStatus: UploadStatus.REPLACED,
          replacedByUploadId: newUploadId,
        },
      }),
      this.prisma.uploadedFile.update({
        where: { id: newUploadId },
        data: {
          duplicateResolution: resolution,
          duplicateResolvedAt: new Date(),
          forceSkipDuplicate: true,
          uploadStatus: UploadStatus.UPLOADED,
        },
      }),
      this.prisma.parserJob.update({
        where: { id: jobId },
        data: {
          status: ParserJobStatus.PENDING,
          duplicateOfUploadId: null,
          errorDetails: Prisma.JsonNull,
          completedAt: null,
        },
      }),
    ]);

    await this.runJob(jobId);

    return {
      resolution,
      newUploadId,
      replacedUploadId: existingId,
      message: '기존 RAW 거래를 제거하고 새 파일로 다시 파싱합니다.',
    };
  }

  private async keepBoth(
    newUploadId: string,
    jobId: string,
    resolution: DuplicateResolution,
  ) {
    await this.prisma.uploadedFile.update({
      where: { id: newUploadId },
      data: {
        duplicateResolution: resolution,
        duplicateResolvedAt: new Date(),
        forceSkipDuplicate: true,
        uploadStatus: UploadStatus.UPLOADED,
      },
    });

    await this.prisma.parserJob.update({
      where: { id: jobId },
      data: {
        status: ParserJobStatus.PENDING,
        duplicateOfUploadId: null,
        completedAt: null,
      },
    });

    await this.runJob(jobId);

    return {
      resolution,
      newUploadId,
      message: '중복 검사를 건너뛰고 새 파일 거래를 추가합니다.',
    };
  }

  private async runJob(jobId: string): Promise<void> {
    if (this.config.get<string>('NODE_ENV') === 'test') {
      await this.parserJobProcessor.process(jobId);
    } else {
      this.parserJobProcessor.enqueue(jobId);
    }
  }

  private async loadDuplicateUpload(uploadId: string, corporationId: string) {
    const upload = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadId, corporationId },
      include: {
        parserJobs: {
          where: { status: ParserJobStatus.DUPLICATE_CANDIDATE },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!upload || upload.uploadStatus !== UploadStatus.DUPLICATE_CANDIDATE) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '중복 후보 업로드가 아닙니다.',
        HttpStatus.BAD_REQUEST,
        { uploadId },
      );
    }

    return upload;
  }

  private summarizeUpload(
    file: {
      id: string;
      originalFileName: string;
      sourceType: string;
      periodKey: string | null;
      rowCount: number | null;
      totalAmount: Prisma.Decimal | null;
      uploadStatus: UploadStatus;
      createdAt: Date;
      _count?: { transactions: number };
    },
  ) {
    return {
      uploadId: file.id,
      fileName: file.originalFileName,
      sourceType: file.sourceType,
      periodKey: file.periodKey,
      rowCount: file.rowCount,
      totalAmount: file.totalAmount?.toString() ?? null,
      uploadStatus: file.uploadStatus,
      transactionCount: file._count?.transactions ?? null,
      createdAt: file.createdAt,
    };
  }
}
