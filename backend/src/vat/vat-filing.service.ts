import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, VatFiling, VatFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { VatAggregationService } from './vat-aggregation.service';
import { VatCrossProofDuplicateService } from './vat-cross-proof-duplicate.service';
import { VatCrossProofDuplicateAction } from './vat-cross-proof-duplicate.types';
import { VatEligibilityService } from './vat-eligibility.service';
import { VatEligibilityStatus } from './vat-eligibility.types';
import { VatPaperInvoiceService, type AddVatPaperInvoiceInput } from './vat-paper-invoice.service';
import { assertVatConfirmReady } from './vat-confirm-guard.util';
import { assertVatMarkFiledReady } from './vat-filing-guard.util';
import {
  cleanupPaperInvoicesForFiling,
  VAT_FILING_SMOKE_RESET_DATA,
} from './vat-filing-smoke-reset.util';
import {
  clampPeriodStartForBusinessOpened,
  getVatFilingPeriodDefinition,
  parseDateOnly,
  resolveSeasonVatFiling,
  type VatFilingPeriodDefinition,
} from './vat-filing-period.util';

function decimalToString(value: Prisma.Decimal | null | undefined): string {
  if (value == null) return '0';
  return value.toFixed(0);
}

function dateToIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

@Injectable()
export class VatFilingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly eligibility: VatEligibilityService,
    private readonly aggregation: VatAggregationService,
    private readonly crossProofDuplicates: VatCrossProofDuplicateService,
    private readonly paperInvoices: VatPaperInvoiceService,
  ) {}

  async getCurrent(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const season = resolveSeasonVatFiling();
    const filing = await this.getOrCreateFiling(corporationId, season);
    return this.toCurrentResponse(filing, season);
  }

  async prepare(
    corporationId: string,
    actorUserId: string,
    filingId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.vatFiling.findFirst({
      where: { id: filingId, corporationId },
    });

    if (!filing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '부가세 신고 건을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { filingId },
      );
    }

    const { filing: updated, aggregation, duplicates } =
      await this.aggregation.prepareFiling(filing);

    const period = getVatFilingPeriodDefinition(
      updated.kind,
      updated.taxYear,
    );

    return {
      ...(await this.toCurrentResponse(updated, period)),
      aggregation: {
        buckets: aggregation.buckets,
        warnings: aggregation.warnings,
        crossCheck: aggregation.crossCheck,
        skippedCount: aggregation.skipped.length,
      },
      duplicates: {
        pendingBlockingCount: duplicates.pendingBlockingCount,
        pendingWarningCount: duplicates.pendingWarningCount,
        autoExcludedBlockingCount: duplicates.autoExcludedBlockingCount,
        excludedCardTransactionIds: duplicates.excludedCardTransactionIds,
        candidates: duplicates.candidates,
      },
    };
  }

  async listDuplicates(
    corporationId: string,
    actorUserId: string,
    filingId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    const assessment = await this.crossProofDuplicates.assessForFiling(filing);

    return {
      pendingBlockingCount: assessment.pendingBlockingCount,
      pendingWarningCount: assessment.pendingWarningCount,
      autoExcludedBlockingCount: assessment.autoExcludedBlockingCount,
      excludedCardTransactionIds: assessment.excludedCardTransactionIds,
      candidates: assessment.candidates,
    };
  }

  async resolveDuplicate(
    corporationId: string,
    actorUserId: string,
    filingId: string,
    input: {
      apTransactionId: string;
      cardTransactionId: string;
      action: VatCrossProofDuplicateAction;
    },
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    const assessment = await this.crossProofDuplicates.resolveDuplicate(
      filing,
      actorUserId,
      input,
    );

    return {
      pendingBlockingCount: assessment.pendingBlockingCount,
      pendingWarningCount: assessment.pendingWarningCount,
      autoExcludedBlockingCount: assessment.autoExcludedBlockingCount,
      excludedCardTransactionIds: assessment.excludedCardTransactionIds,
      candidates: assessment.candidates,
    };
  }

  private async requireFiling(corporationId: string, filingId: string) {
    const filing = await this.prisma.vatFiling.findFirst({
      where: { id: filingId, corporationId },
    });

    if (!filing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '부가세 신고 건을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { filingId },
      );
    }

    return filing;
  }

  async getSummary(
    corporationId: string,
    actorUserId: string,
    filingId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    const period = getVatFilingPeriodDefinition(filing.kind, filing.taxYear);
    const periodStart = dateToIsoDate(filing.periodStart);
    const periodEnd = dateToIsoDate(filing.periodEnd);

    const eligibility = await this.eligibility.evaluate(filing.corporationId, {
      kind: filing.kind,
      taxYear: filing.taxYear,
      periodStart,
      periodEnd,
      vatFilingId: filing.id,
    });

    if (eligibility.status === VatEligibilityStatus.PROVISIONAL_ASSESSMENT_ONLY) {
      return this.aggregation.buildProvisionalAssessmentSummary(
        filing,
        eligibility,
        period,
      );
    }

    const bundle = await this.aggregation.computeFilingSummaryBundle(filing);
    return this.aggregation.buildSummaryResponse(filing, eligibility, bundle);
  }

  async confirm(
    corporationId: string,
    actorUserId: string,
    filingId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    const period = getVatFilingPeriodDefinition(filing.kind, filing.taxYear);
    const periodStart = dateToIsoDate(filing.periodStart);
    const periodEnd = dateToIsoDate(filing.periodEnd);

    const eligibility = await this.eligibility.evaluate(filing.corporationId, {
      kind: filing.kind,
      taxYear: filing.taxYear,
      periodStart,
      periodEnd,
      vatFilingId: filing.id,
    });

    if (eligibility.status === VatEligibilityStatus.PROVISIONAL_ASSESSMENT_ONLY) {
      return this.aggregation.buildProvisionalAssessmentSummary(
        filing,
        eligibility,
        period,
      );
    }

    const bundle = await this.aggregation.computeFilingSummaryBundle(filing);
    const summary = this.aggregation.buildSummaryResponse(
      filing,
      eligibility,
      bundle,
    );

    assertVatConfirmReady({
      status: filing.status,
      preparedAt: filing.preparedAt,
      omissionCheckCompletedAt: filing.omissionCheckCompletedAt,
      eligibility,
      pendingBlockingCount: summary.duplicates.pendingBlockingCount,
      crossCheck: summary.crossCheck,
      needsReprepare: summary.needsReprepare,
    });

    let activeFiling = filing;
    if (filing.status === VatFilingStatus.REVIEWING) {
      activeFiling = await this.prisma.vatFiling.update({
        where: { id: filing.id },
        data: {
          status: VatFilingStatus.READY_TO_FILE,
          confirmedAt: new Date(),
        },
      });
    }

    return {
      ...summary,
      filing: {
        ...summary.filing,
        status: activeFiling.status,
        preparedAt: activeFiling.preparedAt?.toISOString() ?? null,
      },
      confirmedAt: activeFiling.confirmedAt?.toISOString() ?? null,
      hometaxGuideMessage: '이 금액으로 홈택스 별지 제21호에 입력하세요.',
    };
  }

  async completeOmissionCheck(
    corporationId: string,
    actorUserId: string,
    filingId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    if (filing.status === VatFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.VAT_ALREADY_FILED,
        '이미 신고 완료된 부가세 건입니다.',
        HttpStatus.CONFLICT,
        { filingId },
      );
    }
    if (filing.preparedAt == null) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '신고값 집계 후 누락 확인을 할 수 있습니다.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    await this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: { omissionCheckCompletedAt: new Date() },
    });

    return this.confirm(corporationId, actorUserId, filingId);
  }

  async updateProvisionalAssessmentTax(
    corporationId: string,
    actorUserId: string,
    filingId: string,
    amount: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    const updated = await this.aggregation.applyProvisionalAssessmentTax(
      filing,
      amount,
    );

    const period = getVatFilingPeriodDefinition(updated.kind, updated.taxYear);
    const periodStart = dateToIsoDate(updated.periodStart);
    const periodEnd = dateToIsoDate(updated.periodEnd);

    const eligibility = await this.eligibility.evaluate(updated.corporationId, {
      kind: updated.kind,
      taxYear: updated.taxYear,
      periodStart,
      periodEnd,
      vatFilingId: updated.id,
    });

    const bundle = await this.aggregation.computeFilingSummaryBundle(updated);
    const summary = this.aggregation.buildSummaryResponse(
      updated,
      eligibility,
      bundle,
    );

    return {
      ...summary,
      hometaxGuideMessage:
        '예정고지세액이 반영되었습니다. 홈택스 별지 제21호에 입력하세요.',
    };
  }

  async updateOtherSales(
    corporationId: string,
    actorUserId: string,
    filingId: string,
    body: { supplyAmount: number; vatAmount: number },
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    const updated = await this.aggregation.applyOtherSales(filing, body);

    const periodStart = dateToIsoDate(updated.periodStart);
    const periodEnd = dateToIsoDate(updated.periodEnd);

    const eligibility = await this.eligibility.evaluate(updated.corporationId, {
      kind: updated.kind,
      taxYear: updated.taxYear,
      periodStart,
      periodEnd,
      vatFilingId: updated.id,
    });

    const bundle = await this.aggregation.computeFilingSummaryBundle(updated);
    const summary = this.aggregation.buildSummaryResponse(
      updated,
      eligibility,
      bundle,
    );

    return {
      ...summary,
      hometaxGuideMessage:
        '기타매출 (4)이 반영되었습니다. 홈택스 별지 제21호에 입력하세요.',
    };
  }

  async addPaperInvoice(
    corporationId: string,
    actorUserId: string,
    filingId: string,
    input: AddVatPaperInvoiceInput,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    const { transactionId } = await this.paperInvoices.addForFiling(
      corporationId,
      actorUserId,
      filing,
      input,
    );

    const { filing: updated } = await this.aggregation.prepareFiling(filing);
    const eligibility = await this.eligibility.evaluate(updated.corporationId, {
      kind: updated.kind,
      taxYear: updated.taxYear,
      periodStart: dateToIsoDate(updated.periodStart),
      periodEnd: dateToIsoDate(updated.periodEnd),
      vatFilingId: updated.id,
    });
    const bundle = await this.aggregation.computeFilingSummaryBundle(updated);
    const summary = this.aggregation.buildSummaryResponse(
      updated,
      eligibility,
      bundle,
    );

    return { ...summary, addedTransactionId: transactionId };
  }

  async markFiled(
    corporationId: string,
    actorUserId: string,
    filingId: string,
    receiptNumber?: string | null,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    assertVatMarkFiledReady(filing.status);

    const now = new Date();
    const updated = await this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: {
        status: VatFilingStatus.FILED,
        filedAt: now,
        filedByUserId: actorUserId,
        receiptNumber: receiptNumber?.trim() || null,
      },
    });

    const period = getVatFilingPeriodDefinition(
      updated.kind,
      updated.taxYear,
    );

    return {
      ...(await this.toCurrentResponse(updated, period)),
      filedAt: updated.filedAt?.toISOString() ?? null,
      receiptNumber: updated.receiptNumber,
      message: '부가세 신고가 완료 처리되었습니다.',
    };
  }

  /** 로컬·스모크 전용 — VAT_SMOKE_RESET_ENABLED=true 필요 */
  async smokeReset(
    corporationId: string,
    actorUserId: string,
    filingId: string,
  ) {
    if (process.env.VAT_SMOKE_RESET_ENABLED !== 'true') {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        '스모크 리셋이 비활성화되어 있습니다. 서버에 VAT_SMOKE_RESET_ENABLED=true 를 설정하세요.',
        HttpStatus.FORBIDDEN,
      );
    }

    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.requireFiling(corporationId, filingId);
    const cleanup = await cleanupPaperInvoicesForFiling(
      this.prisma,
      corporationId,
      filing.periodStart,
      filing.periodEnd,
    );

    const updated = await this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: { ...VAT_FILING_SMOKE_RESET_DATA },
    });

    const period = getVatFilingPeriodDefinition(
      updated.kind,
      updated.taxYear,
    );

    return {
      ...(await this.toCurrentResponse(updated, period)),
      message:
        '스모크 리셋 완료 — 앱에서 다시 집계·신고 플로우를 검증할 수 있습니다.',
      smokeReset: cleanup,
    };
  }

  async getById(
    corporationId: string,
    actorUserId: string,
    filingId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.vatFiling.findFirst({
      where: { id: filingId, corporationId },
    });

    if (!filing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '부가세 신고 건을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { filingId },
      );
    }

    const period = getVatFilingPeriodDefinition(filing.kind, filing.taxYear);
    return this.toCurrentResponse(filing, period);
  }

  private async getOrCreateFiling(
    corporationId: string,
    period: VatFilingPeriodDefinition,
  ): Promise<VatFiling> {
    const meta = await this.prisma.corporateMetaProfile.findUnique({
      where: { corporationId },
      select: { businessOpenedAt: true },
    });

    const effectivePeriodStart = clampPeriodStartForBusinessOpened(
      period.periodStart,
      meta?.businessOpenedAt,
    );

    const existing = await this.prisma.vatFiling.findUnique({
      where: {
        corporationId_kind_periodStart: {
          corporationId,
          kind: period.kind,
          periodStart: parseDateOnly(effectivePeriodStart),
        },
      },
    });

    if (existing) {
      return existing;
    }

    return this.prisma.vatFiling.create({
      data: {
        corporationId,
        kind: period.kind,
        taxYear: period.taxYear,
        filingKey: period.filingKey,
        periodStart: parseDateOnly(effectivePeriodStart),
        periodEnd: parseDateOnly(period.periodEnd),
        dueDate: parseDateOnly(period.dueDate),
        status: VatFilingStatus.NOT_STARTED,
      },
    });
  }

  private async toCurrentResponse(
    filing: VatFiling,
    period: VatFilingPeriodDefinition,
  ) {
    const periodStart = dateToIsoDate(filing.periodStart);
    const periodEnd = dateToIsoDate(filing.periodEnd);

    const eligibility = await this.eligibility.evaluate(filing.corporationId, {
      kind: filing.kind,
      taxYear: filing.taxYear,
      periodStart,
      periodEnd,
      vatFilingId: filing.id,
    });

    return {
      filing: {
        id: filing.id,
        kind: filing.kind,
        taxYear: filing.taxYear,
        filingKey: filing.filingKey,
        displayLabel: period.displayLabel,
        periodRangeLabel: period.periodRangeLabel,
        filingDueGuide: period.filingDueGuide,
        periodStart,
        periodEnd,
        dueDate: dateToIsoDate(filing.dueDate),
        status: filing.status,
        amounts: {
          salesTaxInvoiceSupply: decimalToString(filing.salesTaxInvoiceSupply),
          salesTaxInvoiceVat: decimalToString(filing.salesTaxInvoiceVat),
          outputVatTotal: decimalToString(filing.outputVatTotal),
          purchaseInvoiceVat: decimalToString(filing.purchaseInvoiceVat),
          purchaseCardVat: decimalToString(filing.purchaseCardVat),
          nonDeductibleVat: decimalToString(filing.nonDeductibleVat),
          inputVatDeductible: decimalToString(filing.inputVatDeductible),
          primaryNetVat: decimalToString(filing.primaryNetVat),
          provisionalFilingPaidTax: decimalToString(
            filing.provisionalFilingPaidTax,
          ),
          provisionalAssessmentTax: decimalToString(
            filing.provisionalAssessmentTax,
          ),
          otherSalesSupply: decimalToString(filing.otherSalesSupply),
          otherSalesVat: decimalToString(filing.otherSalesVat),
          finalPayableVat: decimalToString(filing.finalPayableVat),
        },
        preparedAt: filing.preparedAt?.toISOString() ?? null,
        confirmedAt: filing.confirmedAt?.toISOString() ?? null,
        omissionCheckCompletedAt:
          filing.omissionCheckCompletedAt?.toISOString() ?? null,
        filedAt: filing.filedAt?.toISOString() ?? null,
        receiptNumber: filing.receiptNumber,
      },
      eligibility,
    };
  }
}
