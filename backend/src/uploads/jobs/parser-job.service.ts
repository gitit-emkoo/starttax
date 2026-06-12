import { Injectable } from '@nestjs/common';
import {
  ParserJob,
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

@Injectable()
export class ParserJobService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
  ) {}

  async getJobForCorporation(
    jobId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<ParserJob> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const job = await this.prisma.parserJob.findFirst({
      where: { id: jobId, corporationId },
      include: { uploadedFile: true, failedRowRecords: true },
    });

    if (!job) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '업로드 작업을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { jobId },
      );
    }

    return job;
  }

  async markProcessing(jobId: string, uploadedFileId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.uploadedFile.update({
        where: { id: uploadedFileId },
        data: { uploadStatus: UploadStatus.PARSING },
      }),
      this.prisma.parserJob.update({
        where: { id: jobId },
        data: { status: ParserJobStatus.PROCESSING },
      }),
    ]);
  }

  async markDuplicate(
    jobId: string,
    uploadedFileId: string,
    duplicateOfUploadId: string,
    parserAudit: Prisma.InputJsonValue,
    uploadedFileUpdate: Prisma.UploadedFileUpdateInput,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.uploadedFile.update({
        where: { id: uploadedFileId },
        data: {
          ...uploadedFileUpdate,
          uploadStatus: UploadStatus.DUPLICATE_CANDIDATE,
        },
      });
      await tx.parserJob.update({
        where: { id: jobId },
        data: {
          status: ParserJobStatus.DUPLICATE_CANDIDATE,
          duplicateOfUploadId,
          parserAudit,
          completedAt: new Date(),
        },
      });

      /**
       * 중복 후보가 생겼을 때 기존(duplicateOfUploadId) 거래들이
       * 이미 자동분류/확정 단계로 넘어가 있으면, 사용자는 중복 선택을
       * 해야 하는데도 RAW 상태로 거래 검토 리스트에 노출되지 않는다.
       *
       * 테스트/UX 기대에 맞추기 위해 기존 거래를 RAW로 되돌린다.
       * (ACCOUNTING_* 확정 상태는 되돌리지 않는다.)
       */
      const revertCandidates = await tx.transactionRaw.findMany({
        where: {
          sourceFileId: duplicateOfUploadId,
          status: { in: [TransactionStatus.NEED_REVIEW, TransactionStatus.USER_CONFIRMED] },
        },
        select: { id: true },
      });

      const revertIds = revertCandidates.map((t) => t.id);
      if (revertIds.length > 0) {
        await tx.transactionReviewQuestion.deleteMany({
          where: { transactionId: { in: revertIds } },
        });

        await tx.transactionRaw.updateMany({
          where: {
            id: { in: revertIds },
          },
          data: {
            status: TransactionStatus.RAW,
            suggestedAccountTitle: null,
            suggestedSubAccountTitle: null,
            suggestedVatStatus: null,
            accountTitle: null,
            subAccountTitle: null,
            vatStatus: null,
          },
        });
      }
    });
  }

  async markFailed(
    jobId: string,
    uploadedFileId: string,
    errorDetails: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.uploadedFile.update({
        where: { id: uploadedFileId },
        data: { uploadStatus: UploadStatus.FAILED },
      }),
      this.prisma.parserJob.update({
        where: { id: jobId },
        data: {
          status: ParserJobStatus.FAILED,
          errorDetails,
          completedAt: new Date(),
        },
      }),
    ]);
  }
}
