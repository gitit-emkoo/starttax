import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { HttpStatus } from '@nestjs/common';

type PrismaTx = Prisma.TransactionClient;

@Injectable()
export class CorporationAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async assertMember(
    corporationId: string,
    actorUserId: string,
    tx?: PrismaTx,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    const membership = await client.corporationMember.findFirst({
      where: {
        corporationId,
        userId: actorUserId,
      },
    });

    if (!membership) {
      throw new AppException(
        ErrorCodes.FORBIDDEN_CORPORATION_ACCESS,
        '해당 법인에 대한 접근 권한이 없습니다.',
        HttpStatus.FORBIDDEN,
        { corporationId, actorUserId },
      );
    }
  }

  async assertTransactionBelongsToCorporation(
    transactionId: string,
    corporationId: string,
    tx?: PrismaTx,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    const count = await client.transactionRaw.count({
      where: { id: transactionId, corporationId },
    });

    if (count === 0) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '거래를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { transactionId, corporationId },
      );
    }
  }
}
