import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ParserFailedRow as ParserFailedRowDto } from '../../parsers/types/parser-output.row';

@Injectable()
export class ParserFailedRowWriter {
  constructor(private readonly prisma: PrismaService) {}

  async replaceForJob(
    parserJobId: string,
    corporationId: string,
    rows: ParserFailedRowDto[],
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.parserFailedRow.deleteMany({ where: { parserJobId } });
    if (rows.length === 0) {
      return;
    }
    await client.parserFailedRow.createMany({
      data: rows.map((row) => ({
        parserJobId,
        corporationId,
        rowNumber: row.rowNumber,
        rawPayload: row.rawPayload as Prisma.InputJsonValue,
        errorCode: row.errorCode,
        errorMessage: row.errorMessage,
      })),
    });
  }
}
