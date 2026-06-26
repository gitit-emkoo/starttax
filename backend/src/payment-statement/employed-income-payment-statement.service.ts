import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PaymentStatementFilingStatus,
  PaymentStatementKind,
  Prisma,
  WithholdingTaxFilingStatus,
} from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { aggregateEmployedIncomeFromSnapshots } from './employed-income-aggregation.util';
import { buildEmployedIncomeHometaxPayload } from './employed-income-hometax-payload.util';
import {
  EMPLOYED_INCOME_ANNUAL_PAYMENT_MONTH,
  employedIncomeFilingDue,
  formatEmployedFilingDueLabel,
  formatEmployedTaxYearLabel,
} from './employed-income-period.util';
import { MarkPaymentStatementFiledDto } from './dto/mark-payment-statement-filed.dto';

function decimalToString(value: Prisma.Decimal | bigint | number): string {
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') return String(value);
  return value.toFixed(0);
}

@Injectable()
export class EmployedIncomePaymentStatementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
  ) {}

  async getForTaxYear(
    corporationId: string,
    actorUserId: string,
    taxYear: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const aggregation = await this.loadAggregation(corporationId, taxYear);
    const filing = await this.findFiling(corporationId, taxYear);

    return {
      taxYear,
      taxYearLabel: formatEmployedTaxYearLabel(taxYear),
      filingDueLabel: formatEmployedFilingDueLabel(taxYear),
      filedMonthCount: aggregation.filedMonths.length,
      missingMonths: aggregation.missingMonths,
      hasData: aggregation.employees.length > 0,
      aggregation,
      filing: filing ? this.toFilingResponse(filing) : null,
      editable: filing?.status !== PaymentStatementFilingStatus.FILED,
    };
  }

  async prepareForTaxYear(
    corporationId: string,
    actorUserId: string,
    taxYear: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const aggregation = await this.loadAggregation(corporationId, taxYear);
    if (aggregation.employees.length === 0) {
      throw new AppException(
        ErrorCodes.PAYMENT_STATEMENT_NO_LINES,
        '연간 합산할 발행 급여대장이 없습니다. 원천세 FILED 달이 필요합니다.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { taxYear },
      );
    }

    const filing = await this.getOrCreateFiling(corporationId, taxYear);

    if (filing.status === PaymentStatementFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.PAYMENT_STATEMENT_ALREADY_FILED,
        '이미 신고 완료된 지급명세서는 수정할 수 없습니다.',
        HttpStatus.CONFLICT,
        { filingId: filing.id },
      );
    }

    await this.syncLinesFromAggregation(filing.id, taxYear, aggregation);

    const updated = await this.finalizePreparedFiling(filing.id, aggregation);
    return { filing: this.toFilingResponse(updated) };
  }

  async markFiled(
    corporationId: string,
    actorUserId: string,
    filingId: string,
    dto: MarkPaymentStatementFiledDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.paymentStatementFiling.findFirst({
      where: {
        id: filingId,
        corporationId,
        kind: PaymentStatementKind.EMPLOYED_INCOME,
      },
      include: {
        lines: { orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }] },
      },
    });

    if (!filing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '지급명세서를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { filingId },
      );
    }

    if (filing.status === PaymentStatementFilingStatus.FILED) {
      return {
        filing: this.toFilingResponse(filing),
        message: '이미 신고 완료 처리되었습니다.',
      };
    }

    if (filing.status !== PaymentStatementFilingStatus.READY_TO_FILE) {
      throw new AppException(
        ErrorCodes.PAYMENT_STATEMENT_NOT_READY,
        '지급명세서 신고값을 먼저 준비해 주세요.',
        HttpStatus.CONFLICT,
        { filingId },
      );
    }

    const updated = await this.prisma.paymentStatementFiling.update({
      where: { id: filingId },
      data: {
        status: PaymentStatementFilingStatus.FILED,
        filedAt: new Date(),
        filedByUserId: actorUserId,
        receiptNumber: dto.receiptNumber?.trim() || null,
      },
      include: {
        lines: { orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }] },
      },
    });

    return {
      filing: this.toFilingResponse(updated),
      message: '근로소득 지급명세서 신고가 완료 처리되었습니다.',
    };
  }

  private async loadAggregation(corporationId: string, taxYear: number) {
    const filedFilings = await this.prisma.withholdingTaxFiling.findMany({
      where: {
        corporationId,
        year: taxYear,
        status: WithholdingTaxFilingStatus.FILED,
      },
      select: { month: true },
      orderBy: { month: 'asc' },
    });

    const filedMonths = filedFilings.map((f) => f.month);

    const snapshots = await this.prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId, year: taxYear },
      include: { employee: true },
    });

    return aggregateEmployedIncomeFromSnapshots({
      taxYear,
      filedMonths,
      snapshots,
    });
  }

  private findFiling(corporationId: string, taxYear: number) {
    return this.prisma.paymentStatementFiling.findUnique({
      where: {
        corporationId_kind_paymentYear_paymentMonth: {
          corporationId,
          kind: PaymentStatementKind.EMPLOYED_INCOME,
          paymentYear: taxYear,
          paymentMonth: EMPLOYED_INCOME_ANNUAL_PAYMENT_MONTH,
        },
      },
      include: {
        lines: { orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }] },
      },
    });
  }

  private getOrCreateFiling(corporationId: string, taxYear: number) {
    const due = employedIncomeFilingDue(taxYear);
    return this.prisma.paymentStatementFiling.upsert({
      where: {
        corporationId_kind_paymentYear_paymentMonth: {
          corporationId,
          kind: PaymentStatementKind.EMPLOYED_INCOME,
          paymentYear: taxYear,
          paymentMonth: EMPLOYED_INCOME_ANNUAL_PAYMENT_MONTH,
        },
      },
      create: {
        corporationId,
        kind: PaymentStatementKind.EMPLOYED_INCOME,
        paymentYear: taxYear,
        paymentMonth: EMPLOYED_INCOME_ANNUAL_PAYMENT_MONTH,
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
    taxYear: number,
    aggregation: Awaited<ReturnType<typeof this.loadAggregation>>,
  ) {
    await this.prisma.paymentStatementLine.deleteMany({ where: { filingId } });

    const paymentDate = new Date(`${taxYear}-12-31T00:00:00.000Z`);

    await this.prisma.paymentStatementLine.createMany({
      data: aggregation.employees.map((row) => ({
        filingId,
        payeeName: row.payeeName,
        businessRegistrationNumber: null,
        paymentDate,
        grossAmount: new Prisma.Decimal(row.grossSalary),
        withholdingTax: new Prisma.Decimal(
          row.withholdingTax + row.localTax,
        ),
        sourceTransactionId: row.employeeId,
      })),
    });
  }

  private async finalizePreparedFiling(
    filingId: string,
    aggregation: Awaited<ReturnType<typeof this.loadAggregation>>,
  ) {
    const hometaxPayload = buildEmployedIncomeHometaxPayload(aggregation);
    const totalWithholding =
      aggregation.totals.withholdingTax + aggregation.totals.localTax;

    return this.prisma.paymentStatementFiling.update({
      where: { id: filingId },
      data: {
        totalPayment: new Prisma.Decimal(aggregation.totals.grossSalary),
        withholdingTax: new Prisma.Decimal(totalWithholding),
        payeeCount: aggregation.totals.employeeCount,
        hometaxPayload,
        preparedAt: new Date(),
        status: PaymentStatementFilingStatus.READY_TO_FILE,
      },
      include: {
        lines: { orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }] },
      },
    });
  }

  private toFilingResponse(
    filing: Prisma.PaymentStatementFilingGetPayload<{
      include: { lines: true };
    }>,
  ) {
    return {
      id: filing.id,
      kind: filing.kind,
      taxYear: filing.paymentYear,
      taxYearLabel: formatEmployedTaxYearLabel(filing.paymentYear),
      filingDueLabel: formatEmployedFilingDueLabel(filing.paymentYear),
      paymentYear: filing.paymentYear,
      paymentMonth: filing.paymentMonth,
      filingYear: filing.filingYear,
      filingMonth: filing.filingMonth,
      totalPayment: decimalToString(filing.totalPayment),
      withholdingTax: decimalToString(filing.withholdingTax),
      payeeCount: filing.payeeCount,
      status: filing.status,
      hometaxPayload: filing.hometaxPayload,
      preparedAt: filing.preparedAt?.toISOString() ?? null,
      filedAt: filing.filedAt?.toISOString() ?? null,
      receiptNumber: filing.receiptNumber,
      lines: filing.lines.map((line) => ({
        id: line.id,
        payeeName: line.payeeName,
        businessRegistrationNumber: line.businessRegistrationNumber,
        paymentDate: line.paymentDate.toISOString().slice(0, 10),
        grossAmount: decimalToString(line.grossAmount),
        withholdingTax: decimalToString(line.withholdingTax),
        sourceTransactionId: line.sourceTransactionId,
      })),
    };
  }
}
