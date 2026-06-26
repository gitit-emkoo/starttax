import { Injectable } from '@nestjs/common';
import { VatFilingStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  assertMonthReopenNotBlockedByFiledVat,
  type FiledVatFilingRef,
} from './vat-filing-guard.util';

@Injectable()
export class VatFilingGuardService {
  constructor(private readonly prisma: PrismaService) {}

  async listFiledFilings(corporationId: string): Promise<FiledVatFilingRef[]> {
    const rows = await this.prisma.vatFiling.findMany({
      where: { corporationId, status: VatFilingStatus.FILED },
      select: {
        id: true,
        kind: true,
        filingKey: true,
        periodStart: true,
        periodEnd: true,
      },
    });
    return rows;
  }

  async assertMonthReopenAllowed(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<void> {
    const filed = await this.listFiledFilings(corporationId);
    assertMonthReopenNotBlockedByFiledVat(year, month, filed);
  }
}
