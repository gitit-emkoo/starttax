import { Injectable } from '@nestjs/common';
import { Prisma, TransactionStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ParserOutputRow } from '../../parsers/types/parser-output.row';

@Injectable()
export class TransactionRawWriter {
  constructor(private readonly prisma: PrismaService) {}

  async createManyRaw(
    corporationId: string,
    rows: ParserOutputRow[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (rows.length === 0) {
      return 0;
    }

    const client = tx ?? this.prisma;
    const result = await client.transactionRaw.createMany({
      data: rows.map((row) => ({
        corporationId,
        transactionDate: new Date(row.transactionDate),
        merchantName: row.merchantName,
        amount: row.amount,
        vatAmount: row.vatAmount ?? null,
        sourceType: row.sourceType,
        sourceFileId: row.sourceFileId,
        status: TransactionStatus.RAW,
        rawPayload: row.rawPayload as Prisma.InputJsonValue,
        suggestedAccountTitle: null,
        suggestedVatStatus: null,
        accountTitle: null,
        vatStatus: null,
      })),
    });

    return result.count;
  }
}
