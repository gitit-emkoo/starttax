import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PaymentStatementFiling,
  PaymentStatementFilingStatus,
  Prisma,
} from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { MarkPaymentStatementFiledDto } from './dto/mark-payment-statement-filed.dto';
import { UpsertPaymentStatementLineDto } from './dto/upsert-payment-statement-line.dto';
import { calcBusinessIncomeWithholding } from './business-income-withholding.util';
import {
  buildSimpleBusinessHometaxPayload,
  SIMPLE_BUSINESS_INCOME_KIND,
} from './payment-statement-hometax-payload.util';
import {
  filingCalendarMonthForPaymentMonth,
  formatPaymentMonthLabel,
  paymentMonthForFilingCalendarMonth,
} from './payment-statement-period.util';

function decimalToString(value: Prisma.Decimal | bigint | number): string {
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') return String(value);
  return value.toFixed(0);
}

function toMoneyDecimal(value: number): Prisma.Decimal {
  return new Prisma.Decimal(Math.round(value));
}

@Injectable()
export class PaymentStatementFilingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
  ) {}

  async getCurrent(
    corporationId: string,
    actorUserId: string,
    referenceDate: Date = new Date(),
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const calendarYear = referenceDate.getFullYear();
    const calendarMonth = referenceDate.getMonth() + 1;
    const payment = paymentMonthForFilingCalendarMonth(
      calendarYear,
      calendarMonth,
    );

    const filing = await this.prisma.paymentStatementFiling.findUnique({
      where: {
        corporationId_kind_paymentYear_paymentMonth: {
          corporationId,
          kind: SIMPLE_BUSINESS_INCOME_KIND,
          paymentYear: payment.year,
          paymentMonth: payment.month,
        },
      },
      include: {
        lines: {
          orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });

    const lineCount = filing?.lines.length ?? 0;
    const visible = lineCount > 0;

    return {
      visible,
      calendarYear,
      calendarMonth,
      paymentYear: payment.year,
      paymentMonth: payment.month,
      paymentMonthLabel: formatPaymentMonthLabel(payment.year, payment.month),
      filing: filing ? this.toFilingResponse(filing) : null,
    };
  }

  /** 급여 섹션 — 지급 귀속월(장부 월) 기준 조회·입력 */
  async getForPaymentMonth(
    corporationId: string,
    actorUserId: string,
    paymentYear: number,
    paymentMonth: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.paymentStatementFiling.findUnique({
      where: {
        corporationId_kind_paymentYear_paymentMonth: {
          corporationId,
          kind: SIMPLE_BUSINESS_INCOME_KIND,
          paymentYear,
          paymentMonth,
        },
      },
      include: {
        lines: {
          orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });

    const filingDue = filingCalendarMonthForPaymentMonth(
      paymentYear,
      paymentMonth,
    );

    const lineCount = filing?.lines.length ?? 0;
    const totalPayment = filing?.totalPayment ?? new Prisma.Decimal(0);

    return {
      paymentYear,
      paymentMonth,
      paymentMonthLabel: formatPaymentMonthLabel(paymentYear, paymentMonth),
      filingDueYear: filingDue.year,
      filingDueMonth: filingDue.month,
      lineCount,
      totalPayment: decimalToString(totalPayment),
      editable: filing?.status !== PaymentStatementFilingStatus.FILED,
      filing: filing ? this.toFilingResponse(filing) : null,
    };
  }

  async upsertLine(
    corporationId: string,
    actorUserId: string,
    dto: UpsertPaymentStatementLineDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.getOrCreateFiling(
      corporationId,
      dto.paymentYear,
      dto.paymentMonth,
    );

    if (filing.status === PaymentStatementFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.PAYMENT_STATEMENT_ALREADY_FILED,
        '이미 신고 완료된 지급명세서는 수정할 수 없습니다.',
        HttpStatus.CONFLICT,
        { filingId: filing.id },
      );
    }

    const line = await this.prisma.paymentStatementLine.create({
      data: {
        filingId: filing.id,
        payeeName: dto.payeeName.trim(),
        businessRegistrationNumber: dto.businessRegistrationNumber?.trim() || null,
        paymentDate: new Date(`${dto.paymentDate}T00:00:00.000Z`),
        grossAmount: toMoneyDecimal(dto.grossAmount),
        withholdingTax: toMoneyDecimal(
          calcBusinessIncomeWithholding(dto.grossAmount),
        ),
        sourceTransactionId: dto.sourceTransactionId ?? null,
      },
    });

    const prepared = await this.prepareFiling(filing.id);

    return {
      line: this.toLineResponse(line),
      filing: this.toFilingResponse(prepared),
    };
  }

  async prepare(
    corporationId: string,
    actorUserId: string,
    filingId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.assertFilingOwnership(corporationId, filingId);

    const filing = await this.prepareFiling(filingId);
    return { filing: this.toFilingResponse(filing) };
  }

  async markFiled(
    corporationId: string,
    actorUserId: string,
    filingId: string,
    dto: MarkPaymentStatementFiledDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.assertFilingOwnership(corporationId, filingId);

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
      include: { lines: true },
    });

    return {
      filing: this.toFilingResponse(updated),
      message: '지급명세서 신고가 완료 처리되었습니다.',
    };
  }

  private async getOrCreateFiling(
    corporationId: string,
    paymentYear: number,
    paymentMonth: number,
  ): Promise<PaymentStatementFiling> {
    const filingMonth = filingCalendarMonthForPaymentMonth(
      paymentYear,
      paymentMonth,
    );

    return this.prisma.paymentStatementFiling.upsert({
      where: {
        corporationId_kind_paymentYear_paymentMonth: {
          corporationId,
          kind: SIMPLE_BUSINESS_INCOME_KIND,
          paymentYear,
          paymentMonth,
        },
      },
      create: {
        corporationId,
        kind: SIMPLE_BUSINESS_INCOME_KIND,
        paymentYear,
        paymentMonth,
        filingYear: filingMonth.year,
        filingMonth: filingMonth.month,
      },
      update: {},
    });
  }

  private async prepareFiling(filingId: string) {
    const lines = await this.prisma.paymentStatementLine.findMany({
      where: { filingId },
    });

    if (lines.length === 0) {
      throw new AppException(
        ErrorCodes.PAYMENT_STATEMENT_NO_LINES,
        '지급 내역이 없습니다.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { filingId },
      );
    }

    const totalPayment = lines.reduce(
      (sum, line) => sum + BigInt(line.grossAmount.toFixed(0)),
      0n,
    );
    const withholdingTax = lines.reduce(
      (sum, line) => sum + BigInt(line.withholdingTax.toFixed(0)),
      0n,
    );

    const filing = await this.prisma.paymentStatementFiling.findUniqueOrThrow({
      where: { id: filingId },
    });

    const hometaxPayload = buildSimpleBusinessHometaxPayload({
      paymentYear: filing.paymentYear,
      paymentMonth: filing.paymentMonth,
      filingYear: filing.filingYear,
      filingMonth: filing.filingMonth,
      totalPayment,
      withholdingTax,
      payeeCount: lines.length,
      lines: lines.map((line) => ({
        payeeName: line.payeeName,
        businessRegistrationNumber: line.businessRegistrationNumber,
        paymentDate: line.paymentDate,
        grossAmount: BigInt(line.grossAmount.toFixed(0)),
        withholdingTax: BigInt(line.withholdingTax.toFixed(0)),
      })),
    });

    return this.prisma.paymentStatementFiling.update({
      where: { id: filingId },
      data: {
        totalPayment: new Prisma.Decimal(totalPayment.toString()),
        withholdingTax: new Prisma.Decimal(withholdingTax.toString()),
        payeeCount: lines.length,
        hometaxPayload,
        preparedAt: new Date(),
        status: PaymentStatementFilingStatus.READY_TO_FILE,
      },
      include: {
        lines: {
          orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });
  }

  private async assertFilingOwnership(
    corporationId: string,
    filingId: string,
  ) {
    const filing = await this.prisma.paymentStatementFiling.findFirst({
      where: { id: filingId, corporationId },
      include: {
        lines: {
          orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }],
        },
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

    return filing;
  }

  private toFilingResponse(
    filing: PaymentStatementFiling & {
      lines?: Array<{
        id: string;
        payeeName: string;
        businessRegistrationNumber: string | null;
        paymentDate: Date;
        grossAmount: Prisma.Decimal;
        withholdingTax: Prisma.Decimal;
        sourceTransactionId: string | null;
      }>;
    },
  ) {
    return {
      id: filing.id,
      kind: filing.kind,
      paymentYear: filing.paymentYear,
      paymentMonth: filing.paymentMonth,
      filingYear: filing.filingYear,
      filingMonth: filing.filingMonth,
      paymentMonthLabel: formatPaymentMonthLabel(
        filing.paymentYear,
        filing.paymentMonth,
      ),
      totalPayment: decimalToString(filing.totalPayment),
      withholdingTax: decimalToString(filing.withholdingTax),
      payeeCount: filing.payeeCount,
      status: filing.status,
      hometaxPayload: filing.hometaxPayload,
      preparedAt: filing.preparedAt?.toISOString() ?? null,
      filedAt: filing.filedAt?.toISOString() ?? null,
      receiptNumber: filing.receiptNumber,
      lines: (filing.lines ?? []).map((line) => this.toLineResponse(line)),
    };
  }

  private toLineResponse(line: {
    id: string;
    payeeName: string;
    businessRegistrationNumber: string | null;
    paymentDate: Date;
    grossAmount: Prisma.Decimal;
    withholdingTax: Prisma.Decimal;
    sourceTransactionId: string | null;
  }) {
    return {
      id: line.id,
      payeeName: line.payeeName,
      businessRegistrationNumber: line.businessRegistrationNumber,
      paymentDate: line.paymentDate.toISOString().slice(0, 10),
      grossAmount: decimalToString(line.grossAmount),
      withholdingTax: decimalToString(line.withholdingTax),
      sourceTransactionId: line.sourceTransactionId,
    };
  }
}
