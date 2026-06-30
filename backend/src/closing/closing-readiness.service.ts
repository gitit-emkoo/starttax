import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import {
  JournalEntryStatus,
  JournalLineSide,
  MonthClosingReadinessStatus,
  MonthReconciliationStatus,
  PayrollExpenseRunStatus,
  Prisma,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
  WithholdingTaxFilingStatus,
} from '@prisma/client';
import { ReconciliationService } from '../reconciliation/reconciliation.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { ClosingReadinessRule } from './closing-readiness.codes';
import { PrismaService } from '../common/prisma/prisma.service';
import { ClosingAuditService } from './closing-audit.service';
import {
  buildMonthCloseCalendarMessage,
  isMonthPeriodEnded,
  parseMonthRange,
  type MonthRange,
} from './closing-month.util';
import {
  buildExpenseByAccountSummary,
  findExpenseAccount,
} from './closing-expense-summary.util';
import {
  buildSalesByAccountSummary,
  findSalesAccount,
} from './closing-sales-summary.util';
import {
  evaluateMonthReadiness,
  type MonthJournalRow,
  type MonthTransactionRow,
  type ReadinessEvaluationResult,
} from './closing-readiness.evaluator';
import {
  applyPayrollExpenseGate,
  buildExpenseOccurrenceSummary,
  type ExpenseOccurrenceSummary,
} from './expense-occurrence-axis.util';
import {
  buildLedgerReadinessReasons,
  resolveLedgerReadinessStatus,
  type SettlementPendingCounts,
} from './closing-ledger-readiness.util';
import { VatFilingGuardService } from '../vat/vat-filing-guard.service';
import { MonthlyTaskWaiveService } from './monthly-task-waive.service';

function decimalToNumber(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === 'number') return Math.round(value);
  if (typeof value === 'object' && value !== null && 'toNumber' in value) {
    return Math.round((value as { toNumber: () => number }).toNumber());
  }
  return Math.round(Number(value));
}

@Injectable()
export class ClosingReadinessService {
  private readonly logger = new Logger(ClosingReadinessService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly closingAudit: ClosingAuditService,
    private readonly vatFilingGuard: VatFilingGuardService,
    private readonly monthlyTaskWaive: MonthlyTaskWaiveService,
    @Inject(forwardRef(() => ReconciliationService))
    private readonly reconciliation: ReconciliationService,
  ) {}

  /** 거래 이벤트 후 해당 월 readiness 재평가 (비동기·실패 무시) */
  async triggerEvaluateForDate(
    corporationId: string,
    transactionDate: Date,
    resolverUserId?: string,
  ): Promise<void> {
    const year = transactionDate.getUTCFullYear();
    const month = transactionDate.getUTCMonth() + 1;
    try {
      const evaluation = await this.evaluateLedgerReadiness(
        corporationId,
        year,
        month,
      );
      await this.persistEvaluation(corporationId, year, month, evaluation, {
        resolverUserId,
        recordRuleAudits: false,
      });
    } catch (error) {
      this.logger.warn(
        `triggerEvaluate failed corp=${corporationId} ${year}-${month}: ${error}`,
      );
    }
  }

  async triggerEvaluateForUpload(
    corporationId: string,
    uploadedFileId: string,
    resolverUserId?: string,
  ): Promise<void> {
    const txs = await this.prisma.transactionRaw.findMany({
      where: { corporationId, sourceFileId: uploadedFileId },
      select: { transactionDate: true },
    });
    const seen = new Set<string>();
    for (const tx of txs) {
      const year = tx.transactionDate.getUTCFullYear();
      const month = tx.transactionDate.getUTCMonth() + 1;
      const key = `${year}-${month}`;
      if (seen.has(key)) continue;
      seen.add(key);
      await this.triggerEvaluateForDate(
        corporationId,
        tx.transactionDate,
        resolverUserId,
      );
    }
  }

  async closeMonth(
    corporationId: string,
    year: number,
    month: number,
    actorUserId: string,
  ) {
    if (!isMonthPeriodEnded(year, month)) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        buildMonthCloseCalendarMessage(year, month),
        HttpStatus.CONFLICT,
        { year, month, monthPeriodEnded: false },
      );
    }

    const ledger = await this.evaluateLedgerReadiness(corporationId, year, month);
    if (ledger.readinessStatus !== MonthClosingReadinessStatus.CLOSABLE) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '이번 달 장부가 마감 가능한 상태가 아닙니다. 확인할 거래를 먼저 처리해주세요.',
        HttpStatus.CONFLICT,
        { readinessStatus: ledger.readinessStatus, reasons: ledger.reasons },
      );
    }

    const range = this.resolveMonth(year, month);
    const existing = await this.prisma.corporationMonthClosing.findUnique({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
    });

    if (existing?.closedAt) {
      return {
        monthKey: range.monthKey,
        closedAt: existing.closedAt.toISOString(),
        alreadyClosed: true,
      };
    }

    const { accounting: _accounting, ...ledgerEvaluation } = ledger;
    await this.persistEvaluation(corporationId, year, month, ledgerEvaluation, {
      resolverUserId: actorUserId,
      recordRuleAudits: false,
    });

    const closedAt = new Date();
    const summarySnapshot = {
      transactionCounts: ledger.transactionCounts,
      journalCounts: ledger.journalCounts,
      checks: ledger.checks,
      reasons: ledger.reasons,
    } as unknown as Prisma.InputJsonValue;

    const record = await this.prisma.corporationMonthClosing.upsert({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
      create: {
        corporationId,
        year,
        month,
        monthKey: range.monthKey,
        readinessStatus: MonthClosingReadinessStatus.CLOSABLE,
        blockedReasons: ledger.reasons as unknown as Prisma.InputJsonValue,
        summarySnapshot,
        evaluatedAt: new Date(),
        closedAt,
      },
      update: {
        closedAt,
        evaluatedAt: new Date(),
      },
    });

    await this.closingAudit.recordStatusChange({
      corporationId,
      year,
      month,
      monthKey: range.monthKey,
      readinessStatus: MonthClosingReadinessStatus.CLOSABLE,
      previousReadinessStatus: existing?.readinessStatus ?? null,
      reasons: [
        {
          code: ClosingReadinessRule.MONTH_CLOSED,
          count: 1,
          message: '이번 달 월 장부 마감이 완료되었습니다.',
        },
      ],
      resolverUserId: actorUserId,
    });

    await this.closingAudit.recordRuleHits({
      corporationId,
      year,
      month,
      monthKey: range.monthKey,
      readinessStatus: MonthClosingReadinessStatus.CLOSABLE,
      reasons: [
        {
          code: ClosingReadinessRule.MONTH_CLOSED,
          count: 1,
          message: '이번 달 월 장부 마감',
        },
      ],
    });

    return {
      monthKey: range.monthKey,
      closedAt: record.closedAt!.toISOString(),
      alreadyClosed: false,
    };
  }

  async reopenMonth(
    corporationId: string,
    year: number,
    month: number,
    actorUserId: string,
  ) {
    const range = this.resolveMonth(year, month);
    const existing = await this.prisma.corporationMonthClosing.findUnique({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
    });

    if (!existing?.closedAt) {
      return {
        monthKey: range.monthKey,
        reopenedAt: null,
        alreadyOpen: true,
      };
    }

    await this.vatFilingGuard.assertMonthReopenAllowed(
      corporationId,
      year,
      month,
    );

    const ledger = await this.evaluateLedgerReadiness(corporationId, year, month);
    const { accounting: _accounting, ...ledgerEvaluation } = ledger;
    const summarySnapshot = {
      transactionCounts: ledger.transactionCounts,
      journalCounts: ledger.journalCounts,
      checks: ledger.checks,
      reasons: ledger.reasons,
    } as unknown as Prisma.InputJsonValue;

    const reopenedAt = new Date();
    await this.prisma.corporationMonthClosing.update({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
      data: {
        closedAt: null,
        readinessStatus: ledger.readinessStatus,
        blockedReasons: ledger.reasons as unknown as Prisma.InputJsonValue,
        summarySnapshot,
        evaluatedAt: reopenedAt,
      },
    });

    await this.persistEvaluation(corporationId, year, month, ledgerEvaluation, {
      resolverUserId: actorUserId,
      recordRuleAudits: false,
    });

    await this.closingAudit.recordStatusChange({
      corporationId,
      year,
      month,
      monthKey: range.monthKey,
      readinessStatus: ledger.readinessStatus,
      previousReadinessStatus: MonthClosingReadinessStatus.CLOSABLE,
      reasons: [
        {
          code: ClosingReadinessRule.MONTH_REOPENED,
          count: 1,
          message: `${month}월 장부 마감이 취소되었습니다.`,
        },
      ],
      resolverUserId: actorUserId,
    });

    return {
      monthKey: range.monthKey,
      reopenedAt: reopenedAt.toISOString(),
      alreadyOpen: false,
      readinessStatus: ledger.readinessStatus,
    };
  }

  resolveMonth(year: number, month: number): MonthRange {
    return parseMonthRange(year, month);
  }

  private async loadExpenseOccurrenceForMonth(
    corporationId: string,
    range: MonthRange,
  ): Promise<ExpenseOccurrenceSummary> {
    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        transactionDate: { gte: range.start, lt: range.endExclusive },
        sourceType: {
          in: [
            TransactionSourceType.CARD_CSV,
            TransactionSourceType.TAX_INVOICE,
            TransactionSourceType.HOMETAX_EXCEL,
            TransactionSourceType.HOMETAX_CARD_SALES,
            TransactionSourceType.CASH_RECEIPT,
            TransactionSourceType.BANK_CSV,
          ],
        },
      },
      select: {
        sourceType: true,
        status: true,
        sourceFile: { select: { taxInvoiceDirection: true } },
      },
    });
    const [cardSalesWaived, taxInvoicePurchaseWaived, taxInvoiceSalesWaived, cashReceiptPurchaseWaived] =
      await Promise.all([
        this.monthlyTaskWaive.isCardSalesWaived(
          corporationId,
          range.year,
          range.month,
        ),
        this.monthlyTaskWaive.isTaxInvoicePurchaseWaived(
          corporationId,
          range.year,
          range.month,
        ),
        this.monthlyTaskWaive.isTaxInvoiceSalesWaived(
          corporationId,
          range.year,
          range.month,
        ),
        this.monthlyTaskWaive.isCashReceiptPurchaseWaived(
          corporationId,
          range.year,
          range.month,
        ),
      ]);
    const occurrenceRows = rows.map((row) => ({
      sourceType: row.sourceType,
      status: row.status,
      taxInvoiceDirection: row.sourceFile?.taxInvoiceDirection ?? null,
    }));
    const base = buildExpenseOccurrenceSummary(occurrenceRows, {
      cardSalesWaived,
      taxInvoicePurchaseWaived,
      taxInvoiceSalesWaived,
      cashReceiptPurchaseWaived,
    });

    const filing = await this.prisma.withholdingTaxFiling.findUnique({
      where: {
        corporationId_year_month: {
          corporationId,
          year: range.year,
          month: range.month,
        },
      },
    });
    const expenseRun = await this.prisma.payrollExpenseRun.findUnique({
      where: {
        corporationId_year_month: {
          corporationId,
          year: range.year,
          month: range.month,
        },
      },
    });

    let filingStatus: 'DRAFT' | 'READY' | 'FILED' | null = null;
    if (filing) {
      if (filing.status === WithholdingTaxFilingStatus.FILED) {
        filingStatus = 'FILED';
      } else if (filing.status === WithholdingTaxFilingStatus.READY) {
        filingStatus = 'READY';
      } else {
        filingStatus = 'DRAFT';
      }
    }

    let expenseStatus: 'DRAFT' | 'CONFIRMED' | null = null;
    if (expenseRun) {
      expenseStatus =
        expenseRun.status === PayrollExpenseRunStatus.CONFIRMED
          ? 'CONFIRMED'
          : 'DRAFT';
    }

    return applyPayrollExpenseGate(base, {
      hasFiling: !!filing,
      filingStatus,
      expenseStatus,
    });
  }

  async loadMonthData(
    corporationId: string,
    range: MonthRange,
  ): Promise<{
    transactions: MonthTransactionRow[];
    journals: MonthJournalRow[];
  }> {
    const txs = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        processingKind: {
          in: [
            TransactionProcessingKind.EXPENSE_OCCURRENCE,
            TransactionProcessingKind.AP_OCCURRENCE,
            TransactionProcessingKind.AR_OCCURRENCE,
          ],
        },
        transactionDate: {
          gte: range.start,
          lt: range.endExclusive,
        },
      },
      include: {
        reviewQuestions: true,
        memos: { orderBy: { updatedAt: 'desc' }, take: 1 },
        journalEntry: { include: { lines: { orderBy: { lineOrder: 'asc' } } } },
      },
    });

    const transactions: MonthTransactionRow[] = txs.map((tx) => ({
      id: tx.id,
      status: tx.status,
      amount: decimalToNumber(tx.amount),
      accountTitle: tx.accountTitle,
      suggestedAccountTitle: tx.suggestedAccountTitle,
      reviewQuestions: tx.reviewQuestions.map((q) => ({
        questionType: q.questionType,
        status: q.status,
      })),
      memoBody: tx.memos[0]?.body ?? null,
    }));

    const journals: MonthJournalRow[] = txs
      .filter((tx) => tx.journalEntry)
      .map((tx) => ({
        id: tx.journalEntry!.id,
        transactionId: tx.id,
        status: tx.journalEntry!.status,
        accountTitle: tx.journalEntry!.accountTitle,
        lines: tx.journalEntry!.lines.map((l) => ({
          accountTitle: l.accountTitle,
          subAccountTitle: l.subAccountTitle,
          side: l.side,
          amount: decimalToNumber(l.amount),
        })),
      }));

    return { transactions, journals };
  }

  async evaluate(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<ReadinessEvaluationResult & { monthKey: string }> {
    const range = this.resolveMonth(year, month);
    const { transactions, journals } = await this.loadMonthData(
      corporationId,
      range,
    );
    const result = evaluateMonthReadiness({ transactions, journals });
    return { ...result, monthKey: range.monthKey };
  }

  private settlementCountsFromReconciliation(
    reconciliationEval: Awaited<
      ReturnType<ReconciliationService['evaluateReconciliationForMonth']>
    >,
  ): SettlementPendingCounts {
    return {
      unpostedCardSettlementCount: reconciliationEval.unpostedCandidateCount,
      unpostedApPaymentCount: reconciliationEval.unpostedApPaymentCandidateCount,
      unpostedPrepaidCount: reconciliationEval.unpostedPrepaidCandidateCount,
      unpostedArCollectionCount:
        reconciliationEval.unpostedArCollectionCandidateCount,
      unpostedAdvanceReceivedCount:
        reconciliationEval.unpostedAdvanceReceivedCandidateCount,
      misclassifiedBankExpenseCount:
        reconciliationEval.misclassifiedBankExpenseCount,
      allocationIncompleteCount: reconciliationEval.allocationIncompleteCount,
      allocationMismatchCount: reconciliationEval.allocationMismatchCount,
    };
  }

  async evaluateLedgerReadiness(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<
    ReadinessEvaluationResult & {
      monthKey: string;
      accounting: ReadinessEvaluationResult;
    }
  > {
    const range = this.resolveMonth(year, month);
    const accounting = await this.evaluate(corporationId, year, month);
    const reconciliationEval =
      await this.reconciliation.evaluateReconciliationForMonth(
        corporationId,
        year,
        month,
      );
    const expenseOccurrence = await this.loadExpenseOccurrenceForMonth(
      corporationId,
      range,
    );
    const settlement = this.settlementCountsFromReconciliation(
      reconciliationEval,
    );
    const ledgerInput = {
      accounting,
      settlement,
      reconciliationBlocked:
        reconciliationEval.status === MonthReconciliationStatus.BLOCKED,
      expenseOccurrence,
    };
    const readinessStatus = resolveLedgerReadinessStatus(ledgerInput);
    const reasons = buildLedgerReadinessReasons(ledgerInput);

    return {
      ...accounting,
      readinessStatus,
      canCloseMonth: readinessStatus === MonthClosingReadinessStatus.CLOSABLE,
      reasons,
      accounting,
    };
  }

  async persistEvaluation(
    corporationId: string,
    year: number,
    month: number,
    evaluation: ReadinessEvaluationResult,
    options?: { resolverUserId?: string; recordRuleAudits?: boolean },
  ) {
    const range = this.resolveMonth(year, month);
    const existing = await this.prisma.corporationMonthClosing.findUnique({
      where: {
        corporationId_year_month: {
          corporationId,
          year,
          month,
        },
      },
    });

    const summarySnapshot = {
      transactionCounts: evaluation.transactionCounts,
      journalCounts: evaluation.journalCounts,
      checks: evaluation.checks,
      reasons: evaluation.reasons,
    } as unknown as Prisma.InputJsonValue;

    const blockedReasons = evaluation.reasons as unknown as Prisma.InputJsonValue;

    const record = await this.prisma.corporationMonthClosing.upsert({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
      create: {
        corporationId,
        year,
        month,
        monthKey: range.monthKey,
        readinessStatus: evaluation.readinessStatus,
        blockedReasons,
        summarySnapshot,
        evaluatedAt: new Date(),
      },
      update: {
        readinessStatus: evaluation.readinessStatus,
        blockedReasons,
        summarySnapshot,
        evaluatedAt: new Date(),
      },
    });

    await this.closingAudit.recordStatusChange({
      corporationId,
      year,
      month,
      monthKey: range.monthKey,
      readinessStatus: evaluation.readinessStatus,
      previousReadinessStatus: existing?.readinessStatus ?? null,
      reasons: evaluation.reasons,
      resolverUserId: options?.resolverUserId,
    });

    if (options?.recordRuleAudits && evaluation.reasons.length > 0) {
      await this.closingAudit.recordRuleHits({
        corporationId,
        year,
        month,
        monthKey: range.monthKey,
        readinessStatus: evaluation.readinessStatus,
        reasons: evaluation.reasons,
      });
    }

    return record;
  }

  private async loadConfirmedJournalLines(
    corporationId: string,
    range: MonthRange,
  ) {
    return this.prisma.journalEntryLine.findMany({
      where: {
        journalEntry: {
          corporationId,
          status: JournalEntryStatus.CONFIRMED,
          transaction: {
            status: TransactionStatus.ACCOUNTING_CONFIRMED,
            transactionDate: {
              gte: range.start,
              lt: range.endExclusive,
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
  }

  async getExpenseByAccount(
    corporationId: string,
    year: number,
    month: number,
    accountTitle?: string,
  ) {
    const range = this.resolveMonth(year, month);
    const lines = await this.loadConfirmedJournalLines(corporationId, range);
    const journalLines = lines.map((l) => ({
      accountTitle: l.accountTitle,
      subAccountTitle: l.subAccountTitle,
      side: l.side,
      amount: decimalToNumber(l.amount),
    }));
    const summary = buildExpenseByAccountSummary(journalLines);

    if (accountTitle) {
      const account = findExpenseAccount(summary, accountTitle);
      return {
        monthKey: range.monthKey,
        year,
        month,
        expenseTotal: summary.expenseTotal,
        vatInputTotal: summary.vatInputTotal,
        account: account ?? null,
      };
    }

    return {
      monthKey: range.monthKey,
      year,
      month,
      ...summary,
    };
  }

  async getSalesByAccount(
    corporationId: string,
    year: number,
    month: number,
    accountTitle?: string,
  ) {
    const range = this.resolveMonth(year, month);
    const lines = await this.loadConfirmedJournalLines(corporationId, range);
    const journalLines = lines.map((l) => ({
      accountTitle: l.accountTitle,
      subAccountTitle: l.subAccountTitle,
      side: l.side,
      amount: decimalToNumber(l.amount),
    }));
    const summary = buildSalesByAccountSummary(journalLines);

    if (accountTitle) {
      const account = findSalesAccount(summary, accountTitle);
      return {
        monthKey: range.monthKey,
        year,
        month,
        salesTotal: summary.salesTotal,
        vatOutputTotal: summary.vatOutputTotal,
        account: account ?? null,
      };
    }

    return {
      monthKey: range.monthKey,
      year,
      month,
      ...summary,
    };
  }

  async getAccountTotals(
    corporationId: string,
    year: number,
    month: number,
  ) {
    const range = this.resolveMonth(year, month);

    const lines = await this.loadConfirmedJournalLines(corporationId, range);

    const map = new Map<
      string,
      {
        accountTitle: string;
        subAccountTitle: string | null;
        debitSum: number;
        creditSum: number;
        lineCount: number;
      }
    >();

    for (const line of lines) {
      const key = `${line.accountTitle}\0${line.subAccountTitle ?? ''}`;
      const row = map.get(key) ?? {
        accountTitle: line.accountTitle,
        subAccountTitle: line.subAccountTitle,
        debitSum: 0,
        creditSum: 0,
        lineCount: 0,
      };
      const amt = decimalToNumber(line.amount);
      if (line.side === JournalLineSide.DEBIT) {
        row.debitSum += amt;
      } else {
        row.creditSum += amt;
      }
      row.lineCount += 1;
      map.set(key, row);
    }

    const accountLines = [...map.values()]
      .map((r) => ({
        ...r,
        netDebit: r.debitSum - r.creditSum,
      }))
      .sort((a, b) => b.debitSum - a.debitSum);

    const debitSum = accountLines.reduce((s, r) => s + r.debitSum, 0);
    const creditSum = accountLines.reduce((s, r) => s + r.creditSum, 0);

    return {
      monthKey: range.monthKey,
      lines: accountLines,
      totals: {
        debitSum,
        creditSum,
        balanced: debitSum === creditSum,
      },
    };
  }

  async getMonthlySummary(
    corporationId: string,
    year: number,
    month: number,
  ) {
    const range = this.resolveMonth(year, month);
    const evaluation = await this.evaluateLedgerReadiness(
      corporationId,
      year,
      month,
    );
    const accountTotals = await this.getAccountTotals(
      corporationId,
      year,
      month,
    );

    const journalLineInputs = (
      await this.loadConfirmedJournalLines(corporationId, range)
    ).map((l) => ({
      accountTitle: l.accountTitle,
      subAccountTitle: l.subAccountTitle,
      side: l.side,
      amount: decimalToNumber(l.amount),
    }));
    const expenseSummary = buildExpenseByAccountSummary(journalLineInputs);
    const salesSummary = buildSalesByAccountSummary(journalLineInputs);
    const expenseTotal = expenseSummary.expenseTotal;
    const vatInputTotal = expenseSummary.vatInputTotal;
    const salesTotal = salesSummary.salesTotal;
    const vatOutputTotal = salesSummary.vatOutputTotal;

    const stored = await this.prisma.corporationMonthClosing.findUnique({
      where: {
        corporationId_year_month: { corporationId, year, month },
      },
    });

    const closedAt = stored?.closedAt ?? null;
    const isMonthClosed = closedAt != null;
    const readinessStatus = evaluation.readinessStatus;
    const monthPeriodEnded = isMonthPeriodEnded(year, month);

    const reconciliationEval =
      await this.reconciliation.evaluateReconciliationForMonth(
        corporationId,
        year,
        month,
      );

    const ledgerReady =
      !isMonthClosed &&
      readinessStatus === MonthClosingReadinessStatus.CLOSABLE &&
      reconciliationEval.status !== MonthReconciliationStatus.BLOCKED;

    const canCloseMonth = ledgerReady && monthPeriodEnded;
    const canShowHomeCloseButton = ledgerReady && monthPeriodEnded;

    const expenseOccurrence = await this.loadExpenseOccurrenceForMonth(
      corporationId,
      range,
    );

    return {
      monthKey: evaluation.monthKey,
      year,
      month,
      readinessStatus,
      displayStatus: isMonthClosed ? 'MONTH_CLOSED' : readinessStatus,
      isMonthClosed,
      monthPeriodEnded,
      monthCloseCalendarMessage: buildMonthCloseCalendarMessage(year, month),
      canCloseMonth,
      canShowCloseButton: false,
      canShowHomeCloseButton,
      reasons: isMonthClosed ? [] : evaluation.reasons.slice(0, 6),
      transactionCounts: evaluation.transactionCounts,
      journalCounts: evaluation.journalCounts,
      amountSummary: {
        expenseTotal,
        vatInputTotal,
        salesTotal,
        vatOutputTotal,
        /** @deprecated 매입 합계 — expenseTotal 과 동일 */
        purchaseTotal: expenseTotal,
        journalDebitTotal: accountTotals.totals.debitSum,
        journalCreditTotal: accountTotals.totals.creditSum,
      },
      evaluatedAt: stored?.evaluatedAt?.toISOString() ?? null,
      closedAt: closedAt?.toISOString() ?? null,
      reconciliation: {
        status: reconciliationEval.status,
        message: reconciliationEval.message,
        strictMode: reconciliationEval.strictMode,
        unpostedCandidateCount: reconciliationEval.unpostedCandidateCount,
        allocationIncompleteCount: reconciliationEval.allocationIncompleteCount,
        allocationMismatchCount: reconciliationEval.allocationMismatchCount,
        misclassifiedBankExpenseCount:
          reconciliationEval.misclassifiedBankExpenseCount,
        cardPayableBalance: reconciliationEval.cardPayableBalance,
        cardPayableByCard: reconciliationEval.cardPayableByCard ?? [],
        apPayableBalance: reconciliationEval.apPayableBalance,
        apPayableByVendor: reconciliationEval.apPayableByVendor ?? [],
        unpostedApCandidateCount: reconciliationEval.unpostedApCandidateCount,
        unpostedApPaymentCandidateCount:
          reconciliationEval.unpostedApPaymentCandidateCount,
        unpostedPrepaidCandidateCount:
          reconciliationEval.unpostedPrepaidCandidateCount,
        arReceivableBalance: reconciliationEval.arReceivableBalance,
        arReceivableByVendor: reconciliationEval.arReceivableByVendor ?? [],
        unpostedArCandidateCount: reconciliationEval.unpostedArCandidateCount,
        unpostedArCollectionCandidateCount:
          reconciliationEval.unpostedArCollectionCandidateCount,
        unpostedAdvanceReceivedCandidateCount:
          reconciliationEval.unpostedAdvanceReceivedCandidateCount,
      },
      expenseOccurrence,
    };
  }
}
