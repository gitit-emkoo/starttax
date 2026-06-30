import { Injectable } from '@nestjs/common';
import {
  MonthClosingReadinessStatus,
  TransactionStatus,
  VatFilingKind,
  VatFilingStatus,
} from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { isMonthPeriodEnded, parseMonthRange } from '../closing/closing-month.util';
import {
  buildExpenseOccurrenceSummary,
} from '../closing/expense-occurrence-axis.util';
import {
  enumerateMonthsInPeriod,
  getVatFilingPeriodDefinition,
  isProvisionalKind,
  VAT_PROVISIONAL_ASSESSMENT_SUPPLY_THRESHOLD,
} from './vat-filing-period.util';
import {
  buildProvisionalAssessmentGuide,
  provisionalAssessmentReasons,
  resolvePriorFinalFilingKey,
} from './vat-provisional-assessment-mode.util';
import { decimalToMoney } from './vat-transaction-row.util';
import { VatCrossProofDuplicateService } from './vat-cross-proof-duplicate.service';
import {
  VatEligibilityResult,
  VatEligibilityStatus,
} from './vat-eligibility.types';
@Injectable()
export class VatEligibilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crossProofDuplicates: VatCrossProofDuplicateService,
  ) {}

  async evaluate(
    corporationId: string,
    input: {
      kind: VatFilingKind;
      taxYear: number;
      periodStart: string;
      periodEnd: string;
      vatFilingId?: string;
    },
  ): Promise<VatEligibilityResult> {
    const reasons: string[] = [];

    const meta = await this.prisma.corporateMetaProfile.findUnique({
      where: { corporationId },
      select: {
        priorPeriodTaxableSupply: true,
      },
    });

    if (isProvisionalKind(input.kind)) {
      const priorSupply = meta?.priorPeriodTaxableSupply ?? null;
      if (priorSupply == null) {
        return this.buildProvisionalAssessmentOnly(
          input.kind,
          input.taxYear,
          'UNKNOWN',
          null,
          [
            '직전 과세기간 공급가액이 등록되지 않았습니다. 예정고지 여부는 국세청·세무사 고지서로 확인해 주세요.',
          ],
        );
      }
      if (priorSupply < VAT_PROVISIONAL_ASSESSMENT_SUPPLY_THRESHOLD) {
        const guide = await this.resolveProvisionalAssessmentGuide(
          corporationId,
          input.kind,
          input.taxYear,
        );
        return this.buildProvisionalAssessmentOnly(
          input.kind,
          input.taxYear,
          guide.mode,
          guide,
        );
      }
    }

    const months = enumerateMonthsInPeriod(input.periodStart, input.periodEnd);
    for (const { year, month } of months) {
      if (!isMonthPeriodEnded(year, month)) {
        continue;
      }

      const closing = await this.prisma.corporationMonthClosing.findUnique({
        where: {
          corporationId_year_month: { corporationId, year, month },
        },
        select: {
          closedAt: true,
          readinessStatus: true,
        },
      });

      const isClosed = closing?.closedAt != null;
      const isClosable =
        closing?.readinessStatus === MonthClosingReadinessStatus.CLOSABLE;

      if (!isClosed && !isClosable) {
        reasons.push(`${year}년 ${month}월 장부 마감·준비가 완료되지 않았습니다.`);
      }

      const { start, endExclusive } = parseMonthRange(year, month);
      const expenseRows = await this.prisma.transactionRaw.findMany({
        where: {
          corporationId,
          transactionDate: { gte: start, lt: endExclusive },
        },
        select: { sourceType: true, status: true },
      });

      const occurrence = buildExpenseOccurrenceSummary(expenseRows);
      if (occurrence.card.uploaded && !occurrence.cardAxisReady) {
        reasons.push(`${year}년 ${month}월 카드 거래 확인이 필요합니다.`);
      }
      if (!occurrence.taxAxisReady) {
        const legs = [
          occurrence.taxInvoicePurchase,
          occurrence.taxInvoiceSales,
        ];
        if (legs.some((leg) => leg.uploaded)) {
          reasons.push(`${year}년 ${month}월 세금계산서 거래 확인이 필요합니다.`);
        }
      }
    }

    const periodStart = new Date(`${input.periodStart}T00:00:00.000Z`);
    const periodEnd = new Date(`${input.periodEnd}T23:59:59.999Z`);

    const unconfirmedCount = await this.prisma.transactionRaw.count({
      where: {
        corporationId,
        transactionDate: { gte: periodStart, lte: periodEnd },
        status: { not: TransactionStatus.ACCOUNTING_CONFIRMED },
      },
    });

    if (unconfirmedCount > 0) {
      reasons.push(
        `신고 기간 내 미확정 거래 ${unconfirmedCount}건이 있습니다.`,
      );
    }

    if (input.vatFilingId) {
      const filing = await this.prisma.vatFiling.findFirst({
        where: { id: input.vatFilingId, corporationId },
      });

      if (filing) {
        const duplicates = await this.crossProofDuplicates.assessForFiling(
          filing,
        );
        if (duplicates.pendingBlockingCount > 0) {
          reasons.push(
            `교차 중복 의심 ${duplicates.pendingBlockingCount}건 확인이 필요합니다. (세금계산서 유지·카드 제외 권장)`,
          );
        }
      }
    }

    if (reasons.length > 0) {
      return {
        status: VatEligibilityStatus.NEED_DATA_COMPLETION,
        reasons,
      };
    }

    return {
      status: VatEligibilityStatus.SELF_SERVE_AVAILABLE,
      reasons: [],
    };
  }

  private async resolveProvisionalAssessmentGuide(
    corporationId: string,
    kind: VatFilingKind,
    taxYear: number,
  ) {
    const priorRef = resolvePriorFinalFilingKey(kind, taxYear);
    if (!priorRef) {
      return buildProvisionalAssessmentGuide(null);
    }

    const priorFiling = await this.prisma.vatFiling.findFirst({
      where: {
        corporationId,
        kind: priorRef.priorKind,
        taxYear: priorRef.priorTaxYear,
        status: VatFilingStatus.FILED,
      },
      select: { finalPayableVat: true },
    });

    if (!priorFiling) {
      return buildProvisionalAssessmentGuide(null);
    }

    return buildProvisionalAssessmentGuide(
      decimalToMoney(priorFiling.finalPayableVat),
    );
  }

  private buildProvisionalAssessmentOnly(
    kind: VatFilingKind,
    taxYear: number,
    mode: 'PAY' | 'WAIVED' | 'UNKNOWN',
    guide: ReturnType<typeof buildProvisionalAssessmentGuide> | null,
    extraReasons: string[] = [],
  ): VatEligibilityResult {
    const period = getVatFilingPeriodDefinition(kind, taxYear);
    const assessmentGuide = guide ?? buildProvisionalAssessmentGuide(null);
    const resolvedMode = mode === 'UNKNOWN' ? assessmentGuide.mode : mode;

    return {
      status: VatEligibilityStatus.PROVISIONAL_ASSESSMENT_ONLY,
      reasons: [
        ...provisionalAssessmentReasons(resolvedMode, period.filingDueGuide),
        ...extraReasons,
      ],
      provisionalAssessment: {
        ...assessmentGuide,
        mode: resolvedMode,
      },
    };
  }
}
