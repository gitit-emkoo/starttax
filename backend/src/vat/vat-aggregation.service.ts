import { HttpStatus, Injectable } from '@nestjs/common';
import {
  JournalEntryStatus,
  Prisma,
  TransactionStatus,
  VatFiling,
  VatFilingStatus,
} from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { PrismaService } from '../common/prisma/prisma.service';
import { buildExpenseByAccountSummary } from '../closing/closing-expense-summary.util';
import { buildSalesByAccountSummary } from '../closing/closing-sales-summary.util';
import {
  aggregateVatBuckets,
  attachCrossCheckWarnings,
  buildJournalCrossCheck,
} from './vat-bucket-aggregate.util';
import {
  computeFinalPayableVat,
  type VatAggregationResult,
} from './vat-aggregation.types';
import type { VatBucketMap } from './vat-aggregation.types';
import { buildHometaxPayload, type VatHometaxPayload } from './vat-hometax-payload.util';
import {
  buildSummaryAmounts,
  buildSummaryBucketLines,
  detectNeedsReprepare,
} from './vat-filing-summary.util';
import type {
  VatFilingSummaryBuildInput,
  VatFilingSummaryResponse,
  VatSummaryTransactionItem,
} from './vat-filing-summary.types';
import { decimalToMoney, resolveRowAmounts } from './vat-transaction-row.util';
import { normalizeBusinessNumber } from '../reconciliation/ap-occurrence/business-number.util';
import { VatCrossProofDuplicateService } from './vat-cross-proof-duplicate.service';
import { buildCrossProofAutoExclusionWarning } from './vat-cross-proof-duplicate.util';
import {
  assertCanUpdateProvisionalAssessmentTax,
  normalizeProvisionalAssessmentTax,
} from './vat-provisional-assessment.util';
import {
  applyOtherSalesToAmounts,
  assertCanUpdateOtherSales,
  normalizeOtherSalesAmounts,
} from './vat-other-sales.util';
import {
  getVatFilingPeriodDefinition,
  pairedProvisionalKind,
  parseDateOnly,
} from './vat-filing-period.util';
import type { VatEligibilityResult } from './vat-eligibility.types';

function dateToIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toDecimal(value: number): Prisma.Decimal {
  return new Prisma.Decimal(Math.round(value));
}

function moneyFromDecimal(value: Prisma.Decimal | null | undefined): number {
  if (value == null) return 0;
  return decimalToMoney(value);
}

function collectBucketTransactionIds(buckets: VatBucketMap): string[] {
  return [
    ...buckets['1'].transactionIds,
    ...buckets['3'].transactionIds,
    ...buckets['10'].transactionIds,
    ...buckets['11'].transactionIds,
    ...buckets['15'].transactionIds,
    ...buckets['17'].transactionIds,
  ];
}

function withFilingSalesAdjustments(
  filing: VatFiling,
  aggregation: VatAggregationResult,
): VatAggregationResult {
  const amounts = applyOtherSalesToAmounts(aggregation.amounts, {
    supplyAmount: moneyFromDecimal(filing.otherSalesSupply),
    vatAmount: moneyFromDecimal(filing.otherSalesVat),
  });
  return { ...aggregation, amounts };
}

@Injectable()
export class VatAggregationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crossProofDuplicates: VatCrossProofDuplicateService,
  ) {}

  async aggregateForFiling(
    filing: VatFiling,
    options?: { excludedTransactionIds?: ReadonlySet<string> },
  ): Promise<VatAggregationResult> {
    const periodStart = dateToIsoDate(filing.periodStart);
    const periodEnd = dateToIsoDate(filing.periodEnd);

    const corporation = await this.prisma.corporation.findUnique({
      where: { id: filing.corporationId },
      select: { businessNumber: true },
    });
    const corporationBusinessNumber = normalizeBusinessNumber(
      corporation?.businessNumber,
    );

    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId: filing.corporationId,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        transactionDate: {
          gte: parseDateOnly(periodStart),
          lte: parseDateOnly(periodEnd),
        },
      },
      select: {
        id: true,
        transactionDate: true,
        amount: true,
        vatAmount: true,
        sourceType: true,
        processingKind: true,
        vatStatus: true,
        accountTitle: true,
        vendor: {
          select: { businessNumber: true },
        },
      },
      orderBy: { transactionDate: 'asc' },
    });

    const bucketResult = aggregateVatBuckets({
      periodStart,
      periodEnd,
      corporationBusinessNumber,
      rows: rows.map((row) => ({
        id: row.id,
        transactionDate: dateToIsoDate(row.transactionDate),
        amount: decimalToMoney(row.amount),
        vatAmount: row.vatAmount != null ? decimalToMoney(row.vatAmount) : null,
        sourceType: row.sourceType,
        processingKind: row.processingKind,
        vatStatus: row.vatStatus,
        vendorBusinessNumber: row.vendor?.businessNumber ?? null,
        accountTitle: row.accountTitle,
      })),
      excludedTransactionIds: options?.excludedTransactionIds,
    });

    const journalLines = await this.prisma.journalEntryLine.findMany({
      where: {
        journalEntry: {
          corporationId: filing.corporationId,
          status: JournalEntryStatus.CONFIRMED,
          transaction: {
            status: TransactionStatus.ACCOUNTING_CONFIRMED,
            transactionDate: {
              gte: parseDateOnly(periodStart),
              lte: parseDateOnly(periodEnd),
            },
          },
        },
      },
      select: {
        accountTitle: true,
        subAccountTitle: true,
        side: true,
        amount: true,
      },
    });

    const lineInputs = journalLines.map((line) => ({
      accountTitle: line.accountTitle,
      subAccountTitle: line.subAccountTitle,
      side: line.side,
      amount: decimalToMoney(line.amount),
    }));

    const expenseSummary = buildExpenseByAccountSummary(lineInputs);
    const salesSummary = buildSalesByAccountSummary(lineInputs);

    const crossCheck = buildJournalCrossCheck(
      bucketResult.amounts.outputVatTotal,
      bucketResult.amounts.purchaseInvoiceVat +
        bucketResult.amounts.purchaseFixedAssetVat +
        bucketResult.amounts.purchaseCardVat,
      salesSummary.vatOutputTotal,
      expenseSummary.vatInputTotal,
    );

    return attachCrossCheckWarnings(bucketResult, crossCheck);
  }

  async loadDrillDownTransactions(
    corporationId: string,
    buckets: VatBucketMap,
  ): Promise<Map<string, VatSummaryTransactionItem>> {
    const ids = collectBucketTransactionIds(buckets);
    if (ids.length === 0) {
      return new Map();
    }

    const rows = await this.prisma.transactionRaw.findMany({
      where: { corporationId, id: { in: ids } },
      select: {
        id: true,
        transactionDate: true,
        merchantName: true,
        amount: true,
        vatAmount: true,
        sourceType: true,
        processingKind: true,
        vatStatus: true,
      },
    });

    const map = new Map<string, VatSummaryTransactionItem>();
    for (const row of rows) {
      const totalAmount = decimalToMoney(row.amount);
      const split = resolveRowAmounts(
        totalAmount,
        row.vatAmount != null ? decimalToMoney(row.vatAmount) : null,
      );
      map.set(row.id, {
        id: row.id,
        transactionDate: dateToIsoDate(row.transactionDate),
        merchantName: row.merchantName,
        totalAmount: String(totalAmount),
        supplyAmount: String(split.supply),
        vatAmount: String(split.vat),
        sourceType: row.sourceType,
        processingKind: row.processingKind,
        vatStatus: row.vatStatus,
      });
    }

    return map;
  }

  async computeFilingSummaryBundle(filing: VatFiling) {
    const duplicateAssessment = await this.crossProofDuplicates.assessForFiling(
      filing,
    );
    const excludedTransactionIds = new Set(
      duplicateAssessment.excludedCardTransactionIds,
    );

    const aggregation = withFilingSalesAdjustments(
      filing,
      await this.aggregateForFiling(filing, {
        excludedTransactionIds,
      }),
    );
    const deduction = await this.resolveProvisionalDeduction(
      filing,
      aggregation.amounts.primaryNetVat,
    );

    const periodStart = dateToIsoDate(filing.periodStart);
    const periodEnd = dateToIsoDate(filing.periodEnd);
    const period = getVatFilingPeriodDefinition(filing.kind, filing.taxYear);

    const hometaxPayload = buildHometaxPayload({
      kind: filing.kind,
      taxYear: filing.taxYear,
      periodStart,
      periodEnd,
      aggregation,
      provisionalFilingPaidTax: deduction.provisionalFilingPaidTax,
      provisionalAssessmentTax: deduction.provisionalAssessmentTax,
      finalPayableVat: deduction.finalPayableVat,
    });

    const transactionsById = await this.loadDrillDownTransactions(
      filing.corporationId,
      aggregation.buckets,
    );

    return {
      aggregation,
      hometaxPayload,
      deduction,
      duplicateAssessment,
      buildInput: {
        periodStart,
        periodEnd,
        displayLabel: period.displayLabel,
        periodRangeLabel: period.periodRangeLabel,
        filingDueGuide: period.filingDueGuide,
        aggregation,
        hometaxPayload,
        amounts: aggregation.amounts,
        provisionalFilingPaidTax: deduction.provisionalFilingPaidTax,
        provisionalAssessmentTax: deduction.provisionalAssessmentTax,
        finalPayableVat: deduction.finalPayableVat,
        duplicateAssessment,
        transactionsById,
        storedAmounts: filing.preparedAt
          ? {
              salesTaxInvoiceSupply: moneyFromDecimal(
                filing.salesTaxInvoiceSupply,
              ),
              salesTaxInvoiceVat: moneyFromDecimal(filing.salesTaxInvoiceVat),
              outputVatTotal: moneyFromDecimal(filing.outputVatTotal),
              purchaseInvoiceVat: moneyFromDecimal(
                filing.purchaseInvoiceVat,
              ),
              purchaseFixedAssetVat: 0,
              purchaseCardVat: moneyFromDecimal(filing.purchaseCardVat),
              nonDeductibleVat: moneyFromDecimal(filing.nonDeductibleVat),
              inputVatDeductible: moneyFromDecimal(filing.inputVatDeductible),
              primaryNetVat: moneyFromDecimal(filing.primaryNetVat),
              provisionalFilingPaidTax: moneyFromDecimal(
                filing.provisionalFilingPaidTax,
              ),
              provisionalAssessmentTax: moneyFromDecimal(
                filing.provisionalAssessmentTax,
              ),
              otherSalesSupply: moneyFromDecimal(filing.otherSalesSupply),
              otherSalesVat: moneyFromDecimal(filing.otherSalesVat),
              finalPayableVat: moneyFromDecimal(filing.finalPayableVat),
            }
          : null,
        preparedAt: filing.preparedAt,
      } satisfies VatFilingSummaryBuildInput,
    };
  }

  buildSummaryResponse(
    filing: VatFiling,
    eligibility: VatEligibilityResult,
    bundle: Awaited<ReturnType<VatAggregationService['computeFilingSummaryBundle']>>,
  ): VatFilingSummaryResponse {
    const { buildInput, duplicateAssessment, aggregation } = bundle;
    const amounts = buildSummaryAmounts(buildInput);
    const needsReprepare = detectNeedsReprepare(
      buildInput.amounts,
      buildInput.storedAmounts,
      {
        provisionalFilingPaidTax: buildInput.provisionalFilingPaidTax,
        provisionalAssessmentTax: buildInput.provisionalAssessmentTax,
        finalPayableVat: buildInput.finalPayableVat,
      },
      buildInput.preparedAt,
    );

    const warnings = [...aggregation.warnings];
    if (duplicateAssessment.autoExcludedBlockingCount > 0) {
      warnings.unshift(
        buildCrossProofAutoExclusionWarning(
          duplicateAssessment.autoExcludedBlockingCount,
          duplicateAssessment.pendingBlockingCount,
        ),
      );
    }
    if (needsReprepare) {
      warnings.unshift(
        '거래·중복 처리 변경으로 집계값이 달라졌습니다. POST prepare로 재집계해 주세요.',
      );
    }

    return {
      filing: {
        id: filing.id,
        kind: filing.kind,
        taxYear: filing.taxYear,
        filingKey: filing.filingKey,
        displayLabel: buildInput.displayLabel,
        periodRangeLabel: buildInput.periodRangeLabel,
        filingDueGuide: buildInput.filingDueGuide,
        periodStart: buildInput.periodStart,
        periodEnd: buildInput.periodEnd,
        dueDate: dateToIsoDate(filing.dueDate),
        status: filing.status,
        preparedAt: filing.preparedAt?.toISOString() ?? null,
        omissionCheckCompletedAt:
          filing.omissionCheckCompletedAt?.toISOString() ?? null,
      },
      eligibility,
      provisionalAssessmentOnly: false,
      hometaxPayload: buildInput.hometaxPayload,
      hometaxGuideMessage: '이 금액으로 홈택스 별지 제21호에 입력하세요.',
      buckets: buildSummaryBucketLines({
        buckets: aggregation.buckets,
        periodStart: buildInput.periodStart,
        periodEnd: buildInput.periodEnd,
        transactionsById: buildInput.transactionsById,
      }),
      amounts,
      crossCheck: aggregation.crossCheck,
      warnings,
      duplicates: {
        pendingBlockingCount: duplicateAssessment.pendingBlockingCount,
        pendingWarningCount: duplicateAssessment.pendingWarningCount,
        autoExcludedBlockingCount: duplicateAssessment.autoExcludedBlockingCount,
        excludedCardTransactionIds:
          duplicateAssessment.excludedCardTransactionIds,
        candidates: duplicateAssessment.candidates,
      },
      needsReprepare,
      omissionCheckCompletedAt:
        filing.omissionCheckCompletedAt?.toISOString() ?? null,
    };
  }

  buildProvisionalAssessmentSummary(
    filing: VatFiling,
    eligibility: VatEligibilityResult,
    period: {
      displayLabel: string;
      periodRangeLabel: string;
      filingDueGuide: string;
    },
  ): VatFilingSummaryResponse {
    const periodStart = dateToIsoDate(filing.periodStart);
    const periodEnd = dateToIsoDate(filing.periodEnd);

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
        preparedAt: filing.preparedAt?.toISOString() ?? null,
        omissionCheckCompletedAt:
          filing.omissionCheckCompletedAt?.toISOString() ?? null,
      },
      eligibility,
      provisionalAssessmentOnly: true,
      hometaxPayload: null,
      hometaxGuideMessage: null,
      buckets: [],
      amounts: {
        salesTaxInvoiceSupply: '0',
        salesTaxInvoiceVat: '0',
        otherSalesSupply: '0',
        otherSalesVat: '0',
        outputVatTotal: '0',
        purchaseInvoiceVat: '0',
        purchaseFixedAssetVat: '0',
        purchaseCardVat: '0',
        nonDeductibleVat: '0',
        inputVatDeductible: '0',
        primaryNetVat: '0',
        provisionalFilingPaidTax: '0',
        provisionalAssessmentTax: '0',
        finalPayableVat: '0',
      },
      crossCheck: null,
      warnings: [],
      duplicates: {
        pendingBlockingCount: 0,
        pendingWarningCount: 0,
        autoExcludedBlockingCount: 0,
        excludedCardTransactionIds: [],
        candidates: [],
      },
      needsReprepare: false,
      omissionCheckCompletedAt:
        filing.omissionCheckCompletedAt?.toISOString() ?? null,
    };
  }

  async applyProvisionalAssessmentTax(
    filing: VatFiling,
    amount: unknown,
  ): Promise<VatFiling> {
    assertCanUpdateProvisionalAssessmentTax({
      kind: filing.kind,
      status: filing.status,
      preparedAt: filing.preparedAt,
    });

    const normalized = normalizeProvisionalAssessmentTax(amount);

    const withAssessment = await this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: {
        provisionalAssessmentTax: toDecimal(normalized),
      },
    });

    const bundle = await this.computeFilingSummaryBundle(withAssessment);

    return this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: {
        provisionalFilingPaidTax: toDecimal(
          bundle.deduction.provisionalFilingPaidTax,
        ),
        finalPayableVat: toDecimal(bundle.deduction.finalPayableVat),
        hometaxPayload:
          bundle.hometaxPayload as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async applyOtherSales(
    filing: VatFiling,
    input: { supplyAmount: unknown; vatAmount: unknown },
  ): Promise<VatFiling> {
    assertCanUpdateOtherSales({
      kind: filing.kind,
      status: filing.status,
      preparedAt: filing.preparedAt,
    });

    const normalized = normalizeOtherSalesAmounts(input);

    const withOtherSales = await this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: {
        otherSalesSupply: toDecimal(normalized.supplyAmount),
        otherSalesVat: toDecimal(normalized.vatAmount),
      },
    });

    const bundle = await this.computeFilingSummaryBundle(withOtherSales);

    return this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: {
        outputVatTotal: toDecimal(bundle.aggregation.amounts.outputVatTotal),
        primaryNetVat: toDecimal(bundle.aggregation.amounts.primaryNetVat),
        provisionalFilingPaidTax: toDecimal(
          bundle.deduction.provisionalFilingPaidTax,
        ),
        finalPayableVat: toDecimal(bundle.deduction.finalPayableVat),
        hometaxPayload:
          bundle.hometaxPayload as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async resolveProvisionalDeduction(
    filing: VatFiling,
    primaryNetVat: number,
  ) {
    const pairedKind = pairedProvisionalKind(filing.kind);
    let provisionalFilingPaidTax = 0;

    if (pairedKind) {
      const provisional = await this.prisma.vatFiling.findFirst({
        where: {
          corporationId: filing.corporationId,
          kind: pairedKind,
          taxYear: filing.taxYear,
          status: VatFilingStatus.FILED,
        },
        select: { finalPayableVat: true },
      });

      if (provisional?.finalPayableVat != null) {
        provisionalFilingPaidTax = decimalToMoney(provisional.finalPayableVat);
      }
    }

    const assessment = decimalToMoney(filing.provisionalAssessmentTax);

    return computeFinalPayableVat(
      primaryNetVat,
      filing.kind,
      provisionalFilingPaidTax,
      assessment,
    );
  }

  async prepareFiling(
    filing: VatFiling,
    options?: { excludedTransactionIds?: ReadonlySet<string> },
  ): Promise<{
    filing: VatFiling;
    aggregation: VatAggregationResult;
    duplicates: Awaited<
      ReturnType<VatCrossProofDuplicateService['assessForFiling']>
    >;
  }> {
    if (filing.status === VatFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.VAT_ALREADY_FILED,
        '이미 신고 완료된 부가세 건은 재집계할 수 없습니다.',
        HttpStatus.CONFLICT,
        { filingId: filing.id },
      );
    }

    const duplicateAssessment = await this.crossProofDuplicates.assessForFiling(
      filing,
    );

    const excludedFromDuplicates = new Set(
      duplicateAssessment.excludedCardTransactionIds,
    );
    const manualExcluded = options?.excludedTransactionIds ?? new Set<string>();
    const excludedTransactionIds = new Set([
      ...excludedFromDuplicates,
      ...manualExcluded,
    ]);

    const aggregation = withFilingSalesAdjustments(
      filing,
      await this.aggregateForFiling(filing, {
      excludedTransactionIds,
    }),
    );
    const deduction = await this.resolveProvisionalDeduction(
      filing,
      aggregation.amounts.primaryNetVat,
    );

    const periodStart = dateToIsoDate(filing.periodStart);
    const periodEnd = dateToIsoDate(filing.periodEnd);

    const hometaxPayload = buildHometaxPayload({
      kind: filing.kind,
      taxYear: filing.taxYear,
      periodStart,
      periodEnd,
      aggregation,
      provisionalFilingPaidTax: deduction.provisionalFilingPaidTax,
      provisionalAssessmentTax: deduction.provisionalAssessmentTax,
      finalPayableVat: deduction.finalPayableVat,
    });

    const now = new Date();
    const { amounts } = aggregation;

    const updated = await this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: {
        status: VatFilingStatus.REVIEWING,
        salesTaxInvoiceSupply: toDecimal(amounts.salesTaxInvoiceSupply),
        salesTaxInvoiceVat: toDecimal(amounts.salesTaxInvoiceVat),
        outputVatTotal: toDecimal(amounts.outputVatTotal),
        purchaseInvoiceVat: toDecimal(amounts.purchaseInvoiceVat),
        purchaseCardVat: toDecimal(amounts.purchaseCardVat),
        nonDeductibleVat: toDecimal(amounts.nonDeductibleVat),
        inputVatDeductible: toDecimal(amounts.inputVatDeductible),
        primaryNetVat: toDecimal(amounts.primaryNetVat),
        provisionalFilingPaidTax: toDecimal(deduction.provisionalFilingPaidTax),
        provisionalAssessmentTax: toDecimal(deduction.provisionalAssessmentTax),
        finalPayableVat: toDecimal(deduction.finalPayableVat),
        hometaxPayload: hometaxPayload as unknown as Prisma.InputJsonValue,
        preparedAt: now,
        omissionCheckCompletedAt: null,
      },
    });

    return { filing: updated, aggregation, duplicates: duplicateAssessment };
  }
}
