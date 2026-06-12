import { Injectable } from '@nestjs/common';
import { ParserJobStatus, Prisma, UploadStatus } from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CorporationAccessService } from '../../common/corporation/corporation-access.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { ParserJobProcessor } from './parser-job.processor';

interface PreviousAttemptRecord {
  attemptNumber: number;
  status: ParserJobStatus;
  parsedRows: number;
  failedRows: number;
  errorDetails?: unknown;
  parserAudit?: unknown;
  completedAt?: string | null;
  archivedAt: string;
}

@Injectable()
export class ParserJobRetryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly parserJobProcessor: ParserJobProcessor,
    private readonly config: ConfigService,
  ) {}

  async retry(
    jobId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<{ jobId: string; attemptNumber: number }> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const job = await this.prisma.parserJob.findFirst({
      where: { id: jobId, corporationId },
      include: { uploadedFile: true },
    });

    if (!job) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '업로드 작업을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { jobId },
      );
    }

    if (job.status === ParserJobStatus.PROCESSING) {
      throw new AppException(
        ErrorCodes.JOB_RETRY_IN_PROGRESS,
        '이미 처리 중인 작업입니다.',
        HttpStatus.CONFLICT,
        { jobId },
      );
    }

    if (job.status === ParserJobStatus.DUPLICATE_CANDIDATE) {
      throw new AppException(
        ErrorCodes.JOB_RETRY_NOT_ALLOWED,
        '중복 후보 작업은 resolve-duplicate로 처리해주세요.',
        HttpStatus.BAD_REQUEST,
        { jobId },
      );
    }

    if (
      job.status === ParserJobStatus.COMPLETED ||
      job.status === ParserJobStatus.COMPLETED_WITH_ERRORS
    ) {
      throw new AppException(
        ErrorCodes.JOB_RETRY_NOT_ALLOWED,
        '이미 완료된 작업은 재시도할 수 없습니다.',
        HttpStatus.BAD_REQUEST,
        { jobId, status: job.status },
      );
    }

    if (job.status !== ParserJobStatus.FAILED) {
      throw new AppException(
        ErrorCodes.JOB_RETRY_NOT_ALLOWED,
        'FAILED 상태의 작업만 재시도할 수 있습니다.',
        HttpStatus.BAD_REQUEST,
        { jobId, status: job.status },
      );
    }

    const previous = this.readPreviousAttempts(job.previousAttempts);
    const snapshot: PreviousAttemptRecord = {
      attemptNumber: job.attemptNumber,
      status: job.status,
      parsedRows: job.parsedRows,
      failedRows: job.failedRows,
      errorDetails: job.errorDetails ?? undefined,
      parserAudit: job.parserAudit ?? undefined,
      completedAt: job.completedAt?.toISOString() ?? null,
      archivedAt: new Date().toISOString(),
    };

    const nextAttempt = job.attemptNumber + 1;

    await this.prisma.$transaction([
      this.prisma.parserFailedRow.deleteMany({ where: { parserJobId: jobId } }),
      this.prisma.uploadedFile.update({
        where: { id: job.uploadedFileId },
        data: { uploadStatus: UploadStatus.UPLOADED },
      }),
      this.prisma.parserJob.update({
        where: { id: jobId },
        data: {
          status: ParserJobStatus.PENDING,
          attemptNumber: nextAttempt,
          previousAttempts: [...previous, snapshot] as unknown as Prisma.InputJsonValue,
          errorDetails: Prisma.JsonNull,
          parsedRows: 0,
          failedRows: 0,
          completedAt: null,
          retryRequestedAt: new Date(),
        },
      }),
    ]);

    if (this.config.get<string>('NODE_ENV') === 'test') {
      await this.parserJobProcessor.process(jobId);
    } else {
      this.parserJobProcessor.enqueue(jobId);
    }

    return { jobId, attemptNumber: nextAttempt };
  }

  private readPreviousAttempts(value: Prisma.JsonValue | null): PreviousAttemptRecord[] {
    if (!value || !Array.isArray(value)) {
      return [];
    }
    return value as unknown as PreviousAttemptRecord[];
  }
}
