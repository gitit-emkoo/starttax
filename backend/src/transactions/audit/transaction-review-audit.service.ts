import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class TransactionReviewAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async logChange(
    params: {
      transactionId: string;
      corporationId: string;
      actorUserId: string;
      field: string;
      previousValue: unknown;
      newValue: unknown;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.transactionReviewEditLog.create({
      data: {
        transactionId: params.transactionId,
        corporationId: params.corporationId,
        actorUserId: params.actorUserId,
        field: params.field,
        previousValue:
          params.previousValue === undefined
            ? Prisma.JsonNull
            : (params.previousValue as Prisma.InputJsonValue),
        newValue:
          params.newValue === undefined
            ? Prisma.JsonNull
            : (params.newValue as Prisma.InputJsonValue),
      },
    });
  }
}
