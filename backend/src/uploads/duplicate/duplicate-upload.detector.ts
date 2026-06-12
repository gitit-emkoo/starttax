import { Injectable } from '@nestjs/common';
import {
  ParserJobStatus,
  Prisma,
  TransactionSourceType,
  UploadedFile,
  UploadStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class DuplicateUploadDetector {
  constructor(private readonly prisma: PrismaService) {}

  async findExisting(
    corporationId: string,
    sourceType: TransactionSourceType,
    periodKey: string | null,
    rowCount: number,
    totalAmount: Prisma.Decimal,
    excludeUploadId?: string,
  ): Promise<UploadedFile | null> {
    if (!periodKey) {
      return null;
    }

    return this.prisma.uploadedFile.findFirst({
      where: {
        corporationId,
        sourceType,
        periodKey,
        rowCount,
        totalAmount,
        uploadStatus: UploadStatus.COMPLETED,
        duplicateResolvedAt: null,
        id: excludeUploadId ? { not: excludeUploadId } : undefined,
        parserJobs: {
          some: {
            status: {
              in: [
                ParserJobStatus.COMPLETED,
                ParserJobStatus.COMPLETED_WITH_ERRORS,
              ],
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
