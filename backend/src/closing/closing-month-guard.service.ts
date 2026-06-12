import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { PrismaService } from '../common/prisma/prisma.service';
import { getActiveLedgerYearMonth } from './closing-month.util';

@Injectable()
export class ClosingMonthGuardService {
  constructor(private readonly prisma: PrismaService) {}

  async isMonthClosed(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<boolean> {
    const record = await this.prisma.corporationMonthClosing.findUnique({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
      select: { closedAt: true },
    });
    return record?.closedAt != null;
  }

  async assertMonthOpen(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<void> {
    const closed = await this.isMonthClosed(corporationId, year, month);
    if (closed) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        `${month}월 장부가 마감되었습니다. 수정하려면 마감을 먼저 취소해 주세요.`,
        HttpStatus.CONFLICT,
        { year, month, isMonthClosed: true },
      );
    }
  }

  async assertActiveLedgerMonthOpen(corporationId: string): Promise<void> {
    const { year, month } = getActiveLedgerYearMonth();
    await this.assertMonthOpen(corporationId, year, month);
  }
}
