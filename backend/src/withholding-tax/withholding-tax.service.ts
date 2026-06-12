import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, WithholdingTaxFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { parseMonthRange } from '../closing/closing-month.util';
import { enrichHometaxBreakdown } from '../payroll/hometax-breakdown-enrich.util';
import { HometaxBreakdown } from '../payroll/hometax-breakdown.types';
import { PayrollJournalService } from '../payroll/journal/payroll-journal.service';

@Injectable()
export class WithholdingTaxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly payrollJournal: PayrollJournalService,
  ) {}

  async getFiling(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.withholdingTaxFiling.findUnique({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
    });

    if (!filing) {
      throw new AppException(
        ErrorCodes.PAYROLL_NOT_CONFIRMED,
        '이번 달 급여 확인이 필요합니다. 원천세 신고 화면에서 진행해 주세요.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { year, month },
      );
    }

    if (
      filing.status !== WithholdingTaxFilingStatus.READY &&
      filing.status !== WithholdingTaxFilingStatus.FILED
    ) {
      throw new AppException(
        ErrorCodes.PAYROLL_NOT_CONFIRMED,
        '급여 재확정이 필요합니다. 원천세 신고 화면에서 다시 확정해 주세요.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { year, month, status: filing.status },
      );
    }

    return this.toFilingResponse(filing);
  }

  async markFiled(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.withholdingTaxFiling.findUnique({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
    });

    if (!filing) {
      throw new AppException(
        ErrorCodes.PAYROLL_NOT_CONFIRMED,
        '이번 달 급여 확인이 필요합니다. 원천세 신고 화면에서 진행해 주세요.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { year, month },
      );
    }

    if (filing.status === WithholdingTaxFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.PAYROLL_MONTH_FILED,
        '이미 신고 완료 처리된 귀속월입니다.',
        HttpStatus.CONFLICT,
        { year, month },
      );
    }

    if (filing.status !== WithholdingTaxFilingStatus.READY) {
      throw new AppException(
        ErrorCodes.PAYROLL_NOT_CONFIRMED,
        '급여 확정 후 신고 완료 처리할 수 있습니다.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { year, month, status: filing.status },
      );
    }

    const now = new Date();
    const { start, endExclusive } = parseMonthRange(year, month);

    const updated = await this.prisma.$transaction(async (tx) => {
      const filed = await tx.withholdingTaxFiling.update({
        where: { id: filing.id },
        data: {
          status: WithholdingTaxFilingStatus.FILED,
          filedAt: now,
          filedByUserId: actorUserId,
        },
      });

      await tx.employee.updateMany({
        where: {
          corporationId,
          isRepresentative: false,
          terminatedAt: { gte: start, lt: endExclusive },
        },
        data: { isActive: false },
      });

      await this.payrollJournal.createOnFiled(tx, {
        corporationId,
        withholdingTaxFilingId: filing.id,
        year,
        month,
      });

      return filed;
    });

    return this.toFilingResponse(updated);
  }

  private toFilingResponse(filing: {
    year: number;
    month: number;
    monthKey: string;
    employeeCount: number;
    totalGross: number;
    totalNonTaxable: number;
    totalTaxable: number;
    withholdingTax: number;
    localTax: number;
    totalPayment: number;
    taxTableVersion: string;
    hometaxBreakdown: Prisma.JsonValue;
    status: WithholdingTaxFilingStatus;
    confirmedAt: Date | null;
    filedAt: Date | null;
  }) {
    const breakdown = this.parseHometaxBreakdown(filing);

    return {
      year: filing.year,
      month: filing.month,
      monthKey: filing.monthKey,
      attributionLabel: `${filing.month}월 귀속 급여`,
      employeeCount: filing.employeeCount,
      totalGross: filing.totalGross,
      totalNonTaxable: filing.totalNonTaxable,
      totalTaxable: filing.totalTaxable,
      withholdingTax: filing.withholdingTax,
      localTax: filing.localTax,
      totalPayment: filing.totalPayment,
      taxTableVersion: filing.taxTableVersion,
      status: filing.status,
      confirmedAt: filing.confirmedAt?.toISOString() ?? null,
      filedAt: filing.filedAt?.toISOString() ?? null,
      hometaxBreakdown: breakdown,
      hometaxGuideMessage: '이 금액으로 홈택스에 입력하세요',
    };
  }

  private parseHometaxBreakdown(filing: {
    employeeCount: number;
    totalGross: number;
    withholdingTax: number;
    localTax: number;
    hometaxBreakdown: Prisma.JsonValue;
  }): HometaxBreakdown {
    const stored = filing.hometaxBreakdown as HometaxBreakdown | null;
    return enrichHometaxBreakdown(stored, {
      employeeCount: filing.employeeCount,
      totalGross: filing.totalGross,
      withholdingTax: filing.withholdingTax,
      localTax: filing.localTax,
    });
  }
}
