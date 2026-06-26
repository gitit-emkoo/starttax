import { HttpStatus, Injectable } from '@nestjs/common';
import {
  InsuranceTotalSalaryFilingStatus,
  Prisma,
  WithholdingTaxFilingStatus,
} from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { aggregateInsuranceTotalSalaryFromSnapshots } from './insurance-total-salary-aggregation.util';
import { buildInsuranceTotalSalaryEdiPayload } from './insurance-total-salary-edi-payload.util';
import {
  employedIncomeFilingDue,
  formatEmployedFilingDueLabel,
  formatEmployedTaxYearLabel,
} from '../payment-statement/employed-income-period.util';
import { MarkInsuranceTotalSalaryFiledDto } from './dto/mark-insurance-total-salary-filed.dto';

@Injectable()
export class InsuranceTotalSalaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
  ) {}

  async getForFiscalYear(
    corporationId: string,
    actorUserId: string,
    fiscalYear: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const aggregation = await this.loadAggregation(corporationId, fiscalYear);
    const filing = await this.findFiling(corporationId, fiscalYear);

    return {
      fiscalYear,
      fiscalYearLabel: formatEmployedTaxYearLabel(fiscalYear),
      filingDueLabel: formatEmployedFilingDueLabel(fiscalYear),
      filedMonthCount: aggregation.filedMonths.length,
      missingMonths: aggregation.missingMonths,
      hasPayrollData: aggregation.filedMonths.length > 0,
      hasEmployees: aggregation.employees.length > 0,
      aggregation,
      filing: filing ? this.toFilingResponse(filing) : null,
      editable: filing?.status !== InsuranceTotalSalaryFilingStatus.FILED,
    };
  }

  async prepareForFiscalYear(
    corporationId: string,
    actorUserId: string,
    fiscalYear: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const aggregation = await this.loadAggregation(corporationId, fiscalYear);

    const filing = await this.getOrCreateFiling(corporationId, fiscalYear);

    if (filing.status === InsuranceTotalSalaryFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.PAYMENT_STATEMENT_ALREADY_FILED,
        '이미 신고 완료된 보수총액은 수정할 수 없습니다.',
        HttpStatus.CONFLICT,
        { filingId: filing.id },
      );
    }

    await this.syncLinesFromAggregation(filing.id, aggregation);

    const updated = await this.finalizePreparedFiling(filing.id, aggregation);
    return { filing: this.toFilingResponse(updated) };
  }

  async markFiled(
    corporationId: string,
    actorUserId: string,
    filingId: string,
    dto: MarkInsuranceTotalSalaryFiledDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.insuranceTotalSalaryFiling.findFirst({
      where: { id: filingId, corporationId },
      include: {
        lines: { orderBy: [{ payeeName: 'asc' }, { createdAt: 'asc' }] },
      },
    });

    if (!filing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '보수총액 신고를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { filingId },
      );
    }

    if (filing.status === InsuranceTotalSalaryFilingStatus.FILED) {
      return {
        filing: this.toFilingResponse(filing),
        message: '이미 신고 완료 처리되었습니다.',
      };
    }

    if (filing.status !== InsuranceTotalSalaryFilingStatus.READY_TO_FILE) {
      throw new AppException(
        ErrorCodes.PAYMENT_STATEMENT_NOT_READY,
        '보수총액 신고값을 먼저 준비해 주세요.',
        HttpStatus.CONFLICT,
        { filingId },
      );
    }

    const updated = await this.prisma.insuranceTotalSalaryFiling.update({
      where: { id: filingId },
      data: {
        status: InsuranceTotalSalaryFilingStatus.FILED,
        filedAt: new Date(),
        filedByUserId: actorUserId,
        receiptNumber: dto.receiptNumber?.trim() || null,
      },
      include: {
        lines: { orderBy: [{ payeeName: 'asc' }, { createdAt: 'asc' }] },
      },
    });

    return {
      filing: this.toFilingResponse(updated),
      message: '보수총액 신고가 완료 처리되었습니다.',
    };
  }

  private async loadAggregation(corporationId: string, fiscalYear: number) {
    const filedFilings = await this.prisma.withholdingTaxFiling.findMany({
      where: {
        corporationId,
        year: fiscalYear,
        status: WithholdingTaxFilingStatus.FILED,
      },
      select: { month: true },
      orderBy: { month: 'asc' },
    });

    const filedMonths = filedFilings.map((f) => f.month);

    const snapshots = await this.prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId, year: fiscalYear },
      include: { employee: true },
    });

    return aggregateInsuranceTotalSalaryFromSnapshots({
      fiscalYear,
      filedMonths,
      snapshots,
    });
  }

  private findFiling(corporationId: string, fiscalYear: number) {
    return this.prisma.insuranceTotalSalaryFiling.findUnique({
      where: {
        corporationId_fiscalYear: { corporationId, fiscalYear },
      },
      include: {
        lines: { orderBy: [{ payeeName: 'asc' }, { createdAt: 'asc' }] },
      },
    });
  }

  private getOrCreateFiling(corporationId: string, fiscalYear: number) {
    const due = employedIncomeFilingDue(fiscalYear);
    return this.prisma.insuranceTotalSalaryFiling.upsert({
      where: {
        corporationId_fiscalYear: { corporationId, fiscalYear },
      },
      create: {
        corporationId,
        fiscalYear,
        filingYear: due.year,
        filingMonth: due.month,
      },
      update: {
        filingYear: due.year,
        filingMonth: due.month,
      },
    });
  }

  private async syncLinesFromAggregation(
    filingId: string,
    aggregation: Awaited<ReturnType<typeof this.loadAggregation>>,
  ) {
    await this.prisma.insuranceTotalSalaryEmployeeLine.deleteMany({
      where: { filingId },
    });

    if (aggregation.employees.length === 0) return;

    await this.prisma.insuranceTotalSalaryEmployeeLine.createMany({
      data: aggregation.employees.map((row) => ({
        filingId,
        employeeId: row.employeeId,
        payeeName: row.payeeName,
        monthCount: row.monthCount,
        annualGrossSalary: row.annualGrossSalary,
        isTerminated: row.isTerminated,
      })),
    });
  }

  private async finalizePreparedFiling(
    filingId: string,
    aggregation: Awaited<ReturnType<typeof this.loadAggregation>>,
  ) {
    const ediPayload = buildInsuranceTotalSalaryEdiPayload(aggregation);

    return this.prisma.insuranceTotalSalaryFiling.update({
      where: { id: filingId },
      data: {
        totalSalary: aggregation.totals.totalSalary,
        dailyWorkerTotal: aggregation.dailyWorkerTotal,
        under60HourTotal: aggregation.under60HourTotal,
        employeeCount: aggregation.totals.employeeCount,
        ediPayload: ediPayload as unknown as Prisma.InputJsonValue,
        preparedAt: new Date(),
        status: InsuranceTotalSalaryFilingStatus.READY_TO_FILE,
      },
      include: {
        lines: { orderBy: [{ payeeName: 'asc' }, { createdAt: 'asc' }] },
      },
    });
  }

  private toFilingResponse(
    filing: Prisma.InsuranceTotalSalaryFilingGetPayload<{
      include: { lines: true };
    }>,
  ) {
    return {
      id: filing.id,
      fiscalYear: filing.fiscalYear,
      fiscalYearLabel: formatEmployedTaxYearLabel(filing.fiscalYear),
      filingDueLabel: formatEmployedFilingDueLabel(filing.fiscalYear),
      filingYear: filing.filingYear,
      filingMonth: filing.filingMonth,
      totalSalary: filing.totalSalary,
      dailyWorkerTotal: filing.dailyWorkerTotal,
      under60HourTotal: filing.under60HourTotal,
      employeeCount: filing.employeeCount,
      status: filing.status,
      ediPayload: filing.ediPayload,
      preparedAt: filing.preparedAt?.toISOString() ?? null,
      filedAt: filing.filedAt?.toISOString() ?? null,
      receiptNumber: filing.receiptNumber,
      lines: filing.lines.map((line) => ({
        id: line.id,
        employeeId: line.employeeId,
        payeeName: line.payeeName,
        monthCount: line.monthCount,
        annualGrossSalary: line.annualGrossSalary,
        isTerminated: line.isTerminated,
      })),
    };
  }
}
