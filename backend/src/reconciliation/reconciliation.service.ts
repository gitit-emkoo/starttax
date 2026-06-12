import { Inject, Injectable, forwardRef } from '@nestjs/common';
import {
  AllocationAttributionType,
  ApSettlementKind,
  ApPaymentEventStatus,
  ArCollectionEventStatus,
  ArSettlementKind,
  CorporationCardType,
  JournalEntryStatus,
  JournalLineSide,
  PaymentEventKind,
  PaymentEventStatus,
  Prisma,
  StateEntityType,
  SuggestionConfidence,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { SettlementJournalService } from '../accounting/settlement-journal.service';
import { buildPayableSubAccountTitle } from '../corporations/card-billing-preset.util';
import { parseMonthRange } from '../closing/closing-month.util';
import { evaluateMonthReconciliation } from '../closing/reconciliation.evaluator';
import { StateMachineService } from '../common/state-machine/state-machine.service';
import { classifyCardSettlementCandidate } from './card-settlement/card-settlement.classifier';
import {
  isMisclassifiedBankCardExpenseRow,
  toMisclassifiedBankExpenseCandidate,
} from './card-settlement/misclassified-bank-expense.util';
import {
  resolveBankCardUploadAction,
  getBankTransactionDirection,
} from './card-settlement/bank-card-upload-routing';
import { PutCardSettlementAllocationsDto } from './dto/put-card-settlement-allocations.dto';
import { ClosingMonthGuardService } from '../closing/closing-month-guard.service';
import { ClosingReadinessService } from '../closing/closing-readiness.service';
import { linkPaymentEventToCardInTx } from './card-settlement/card-settlement-card-link.util';
import { resolvePayableSubAccountTitleForCard } from './card-settlement/card-payable-sub.util';
import {
  buildDefaultSettlementAllocations,
  type SettlementAllocationLine,
} from './card-settlement/card-settlement-allocation.util';
import { AllocationSuggestionService } from './card-settlement/allocation-suggestion.service';
import type { AllocationWriteLine } from './card-settlement/allocation-suggestion.types';
import { computeApPayableBalances } from './ap-settlement/ap-payable-balance.util';
import {
  buildApPaymentUserMessage,
  buildPrepaidUserMessage,
} from './ap-settlement/ap-payment-matching.util';
import { ApSettlementService } from './ap-settlement/ap-settlement.service';
import { ArSettlementService } from './ar-settlement/ar-settlement.service';
import {
  computeArReceivableBalances,
} from './ar-settlement/ar-receivable-balance.util';
import { computeArAdvanceReceivedBalances } from './ar-settlement/ar-advance-received-balance.util';
import {
  buildAdvanceReceivedUserMessage,
  buildArCollectionUserMessage,
} from './ar-settlement/ar-payment-matching.util';

type PrismaTx = Prisma.TransactionClient;

function decimalToNumber(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === 'number') return Math.round(value);
  if (typeof value === 'object' && value !== null && 'toNumber' in value) {
    return Math.round((value as { toNumber: () => number }).toNumber());
  }
  return Math.round(Number(value));
}

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly settlementJournal: SettlementJournalService,
    private readonly allocationSuggestion: AllocationSuggestionService,
    private readonly stateMachine: StateMachineService,
    private readonly apSettlement: ApSettlementService,
    private readonly arSettlement: ArSettlementService,
    @Inject(forwardRef(() => ClosingReadinessService))
    private readonly closingReadiness: ClosingReadinessService,
    private readonly closingMonthGuard: ClosingMonthGuardService,
  ) {}

  private async assertLedgerMonthOpenForDate(
    corporationId: string,
    date: Date,
  ): Promise<void> {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    await this.closingMonthGuard.assertMonthOpen(corporationId, year, month);
  }

  /**
   * 장부/후보 조회 시 통장 AP·선지급 후보 재동기화 (업로드 직후 분류 누락·상태 꼬임 복구).
   */
  async resyncBankApSettlementForMonth(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<void> {
    const range = parseMonthRange(year, month);
    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceType: TransactionSourceType.BANK_CSV,
        sourceFileId: { not: null },
        transactionDate: { gte: range.start, lt: range.endExclusive },
      },
      select: { sourceFileId: true },
      distinct: ['sourceFileId'],
    });

    for (const row of rows) {
      if (!row.sourceFileId) continue;
      await this.apSettlement.classifyApPaymentsForUpload(
        corporationId,
        row.sourceFileId,
      );
      await this.arSettlement.classifyArCollectionsForUpload(
        corporationId,
        row.sourceFileId,
      );
    }
  }

  async resyncBankArSettlementForMonth(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<void> {
    const range = parseMonthRange(year, month);
    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceType: TransactionSourceType.BANK_CSV,
        sourceFileId: { not: null },
        transactionDate: { gte: range.start, lt: range.endExclusive },
      },
      select: { sourceFileId: true },
      distinct: ['sourceFileId'],
    });

    for (const row of rows) {
      if (!row.sourceFileId) continue;
      await this.arSettlement.classifyArCollectionsForUpload(
        corporationId,
        row.sourceFileId,
      );
    }
  }

  async listCandidates(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const range = parseMonthRange(year, month);

    const events = await this.prisma.paymentEvent.findMany({
      where: {
        corporationId,
        paymentDate: { gte: range.start, lt: range.endExclusive },
        status: PaymentEventStatus.CANDIDATE,
      },
      include: {
        bankTransaction: {
          select: {
            id: true,
            merchantName: true,
            transactionDate: true,
            amount: true,
          },
        },
      },
      orderBy: { paymentDate: 'desc' },
    });

    return {
      monthKey: range.monthKey,
      items: events.map((e) => ({
        id: e.id,
        status: e.status,
        paymentDate: e.paymentDate,
        amount: decimalToNumber(e.amount),
        merchantName: e.bankTransaction.merchantName,
        bankTransactionId: e.bankTransactionId,
      })),
    };
  }

  async getCardSettlementSuggestion(
    paymentEventId: string,
    corporationId: string,
    actorUserId: string,
  ) {
    return this.allocationSuggestion.getSuggestion(
      corporationId,
      paymentEventId,
      actorUserId,
    );
  }

  async confirmCardSettlement(
    paymentEventId: string,
    corporationId: string,
    actorUserId: string,
    options?: { acceptSuggestion?: boolean },
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const existing = await this.prisma.paymentEvent.findFirst({
      where: { id: paymentEventId, corporationId },
    });

    if (!existing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '카드값 납부 건을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { paymentEventId },
      );
    }

    if (existing.status === PaymentEventStatus.POSTED) {
      const journal = await this.prisma.journalEntry.findUnique({
        where: { paymentEventId },
      });
      await this.ensureDefaultAllocations(existing);
      void this.closingReadiness.triggerEvaluateForDate(
        corporationId,
        existing.paymentDate,
        actorUserId,
      );
      return {
        paymentEvent: existing,
        journalEntryId: journal?.id ?? null,
        idempotent: true,
      };
    }

    await this.assertLedgerMonthOpenForDate(corporationId, existing.paymentDate);

    if (existing.status === PaymentEventStatus.VOID) {
      throw new AppException(
        ErrorCodes.SETTLEMENT_INVALID_STATE,
        '취소된 카드값 납부 건입니다.',
        HttpStatus.CONFLICT,
        { paymentEventId },
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      let suggestionSnapshot: Prisma.InputJsonValue | undefined;
      let suggestionConfidence: SuggestionConfidence | undefined;
      let allocationLines: AllocationWriteLine[] | undefined;

      if (options?.acceptSuggestion) {
        const suggestion = await this.allocationSuggestion.buildSuggestionForEvent({
          id: existing.id,
          corporationId: existing.corporationId,
          paymentDate: existing.paymentDate,
          amount: existing.amount,
          cardIssuerKey: existing.cardIssuerKey,
          paymentCardId: existing.paymentCardId,
          bankTransaction: await this.loadBankTransactionContext(
            tx,
            existing.bankTransactionId,
          ),
        });

        if (suggestion.confidence === SuggestionConfidence.LOW) {
          throw new AppException(
            ErrorCodes.SETTLEMENT_SUGGESTION_LOW_CONFIDENCE,
            '카드 사용 내역만으로는 이번 출금을 확실히 나누기 어려워요. 한 번 더 확인해 주세요.',
            HttpStatus.CONFLICT,
            { paymentEventId, confidence: suggestion.confidence },
          );
        }

        suggestionSnapshot = suggestion as unknown as Prisma.InputJsonValue;
        suggestionConfidence = suggestion.confidence;
        allocationLines = this.allocationSuggestion.suggestionToWriteLines(suggestion);
      }

      const updated = await tx.paymentEvent.update({
        where: { id: paymentEventId },
        data: {
          status: PaymentEventStatus.POSTED,
          confirmedAt: new Date(),
          confirmedByUserId: actorUserId,
          postedAt: new Date(),
          ...(suggestionSnapshot
            ? {
                suggestionSnapshot,
                suggestionConfidence,
              }
            : {}),
        },
      });

      if (allocationLines) {
        await this.writeAllocationsInTx(
          tx,
          corporationId,
          paymentEventId,
          allocationLines,
        );
      } else {
        await this.replaceAllocationsInTx(
          tx,
          corporationId,
          paymentEventId,
          updated.paymentDate,
          decimalToNumber(updated.amount),
        );
      }

      await linkPaymentEventToCardInTx(tx, {
        corporationId,
        paymentEventId: updated.id,
        cardIssuerKey: updated.cardIssuerKey,
        paymentCardId: updated.paymentCardId,
        paymentDate: updated.paymentDate,
        bankTransactionId: updated.bankTransactionId,
      });

      const eventForJournal = await tx.paymentEvent.findUniqueOrThrow({
        where: { id: updated.id },
      });
      const journal = await this.settlementJournal.createCardSettlementJournal(
        tx,
        eventForJournal,
      );

      return {
        paymentEvent: eventForJournal,
        journalEntryId: journal.id,
        idempotent: false,
      };
    });

    void this.closingReadiness.triggerEvaluateForDate(
      corporationId,
      existing.paymentDate,
      actorUserId,
    );

    return result;
  }

  async putAllocations(
    paymentEventId: string,
    corporationId: string,
    actorUserId: string,
    dto: PutCardSettlementAllocationsDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const event = await this.prisma.paymentEvent.findFirst({
      where: { id: paymentEventId, corporationId },
    });

    if (!event) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '카드값 납부 건을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { paymentEventId },
      );
    }

    if (event.status !== PaymentEventStatus.POSTED) {
      throw new AppException(
        ErrorCodes.SETTLEMENT_INVALID_STATE,
        '카드값 납부 확인이 완료된 뒤에만 수정할 수 있습니다.',
        HttpStatus.CONFLICT,
        { paymentEventId, status: event.status },
      );
    }

    const expected = decimalToNumber(event.amount);
    const sum = dto.lines.reduce((s, l) => s + l.amount, 0);
    if (sum !== expected) {
      throw new AppException(
        ErrorCodes.SETTLEMENT_ALLOCATION_MISMATCH,
        `입력 합계(${sum.toLocaleString()}원)가 납부 금액(${expected.toLocaleString()}원)과 일치해야 합니다.`,
        HttpStatus.BAD_REQUEST,
        { expected, sum },
      );
    }

    const keys = new Set<string>();
    for (const line of dto.lines) {
      const key = `${line.year}-${line.month}`;
      if (keys.has(key)) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          '같은 월을 두 번 입력할 수 없습니다.',
          HttpStatus.BAD_REQUEST,
          { year: line.year, month: line.month },
        );
      }
      keys.add(key);
    }

    await this.prisma.$transaction(async (tx) => {
      await this.writeAllocationsInTx(
        tx,
        corporationId,
        paymentEventId,
        dto.lines,
      );
    });

    void this.closingReadiness.triggerEvaluateForDate(
      corporationId,
      event.paymentDate,
      actorUserId,
    );

    return { paymentEventId, lines: dto.lines };
  }

  async evaluateReconciliationForMonth(
    corporationId: string,
    year: number,
    month: number,
  ) {
    await this.resyncBankApSettlementForMonth(corporationId, year, month);
    await this.resyncBankArSettlementForMonth(corporationId, year, month);

    const range = parseMonthRange(year, month);

    const unpostedCandidateCount = await this.prisma.paymentEvent.count({
      where: {
        corporationId,
        status: PaymentEventStatus.CANDIDATE,
        paymentDate: { gte: range.start, lt: range.endExclusive },
      },
    });

    const apCandidateBase = {
      corporationId,
      status: ApPaymentEventStatus.CANDIDATE,
      paymentDate: { gte: range.start, lt: range.endExclusive },
    } as const;

    const unpostedApPaymentCandidateCount =
      await this.prisma.apPaymentEvent.count({
        where: {
          ...apCandidateBase,
          settlementKind: ApSettlementKind.AP_PAYMENT,
        },
      });

    const unpostedPrepaidCandidateCount = await this.prisma.apPaymentEvent.count({
      where: {
        ...apCandidateBase,
        settlementKind: ApSettlementKind.PREPAID,
      },
    });

    const unpostedApCandidateCount =
      unpostedApPaymentCandidateCount + unpostedPrepaidCandidateCount;

    const arCandidateBase = {
      corporationId,
      status: ArCollectionEventStatus.CANDIDATE,
      paymentDate: { gte: range.start, lt: range.endExclusive },
    } as const;

    const unpostedArCollectionCandidateCount =
      await this.prisma.arCollectionEvent.count({
        where: {
          ...arCandidateBase,
          settlementKind: ArSettlementKind.AR_COLLECTION,
        },
      });

    const unpostedAdvanceReceivedCandidateCount =
      await this.prisma.arCollectionEvent.count({
        where: {
          ...arCandidateBase,
          settlementKind: ArSettlementKind.ADVANCE_RECEIVED,
        },
      });

    const unpostedArCandidateCount =
      unpostedArCollectionCandidateCount +
      unpostedAdvanceReceivedCandidateCount;

    const postedWithoutAllocation = await this.prisma.paymentEvent.findMany({
      where: {
        corporationId,
        status: PaymentEventStatus.POSTED,
        paymentDate: { gte: range.start, lt: range.endExclusive },
      },
      include: { allocations: true },
    });

    const allocationIncompleteCount = postedWithoutAllocation.filter(
      (e) => e.allocations.length === 0,
    ).length;

    const allocationMismatchCount = postedWithoutAllocation.filter((e) => {
      if (e.allocations.length === 0) return false;
      const expected = decimalToNumber(e.amount);
      const sum = e.allocations.reduce(
        (s, a) => s + decimalToNumber(a.amount),
        0,
      );
      return sum !== expected;
    }).length;

    const misclassifiedBankExpenseCount =
      await this.countMisclassifiedBankExpenses(corporationId, range);

    const strictMode = await this.getReconciliationStrictMode(corporationId);
    const { total: cardPayableBalance, byCard } =
      await this.computeCardPayableBalances(corporationId);
    const { total: apPayableBalance, byVendor } = await computeApPayableBalances(
      this.prisma,
      corporationId,
    );
    const { total: arReceivableBalance, byVendor: arByVendor } =
      await computeArReceivableBalances(this.prisma, corporationId);

    const base = evaluateMonthReconciliation({
      unpostedCandidateCount,
      allocationIncompleteCount,
      allocationMismatchCount,
      misclassifiedBankExpenseCount,
      strictMode,
    });

    return {
      ...base,
      cardPayableBalance,
      cardPayableByCard: byCard,
      apPayableBalance,
      apPayableByVendor: byVendor,
      unpostedApCandidateCount,
      unpostedApPaymentCandidateCount,
      unpostedPrepaidCandidateCount,
      arReceivableBalance,
      arReceivableByVendor: arByVendor,
      unpostedArCandidateCount,
      unpostedArCollectionCandidateCount,
      unpostedAdvanceReceivedCandidateCount,
    };
  }

  async listArCollectionCandidates(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.resyncBankArSettlementForMonth(corporationId, year, month);
    const range = parseMonthRange(year, month);

    const events = await this.prisma.arCollectionEvent.findMany({
      where: {
        corporationId,
        paymentDate: { gte: range.start, lt: range.endExclusive },
        status: ArCollectionEventStatus.CANDIDATE,
      },
      include: {
        vendor: { select: { tradeName: true, businessNumber: true } },
        bankTransaction: {
          select: {
            id: true,
            merchantName: true,
            transactionDate: true,
            amount: true,
          },
        },
      },
      orderBy: { paymentDate: 'desc' },
    });

    return {
      monthKey: range.monthKey,
      items: events.map((e) => ({
        id: e.id,
        status: e.status,
        paymentDate: e.paymentDate,
        amount: decimalToNumber(e.amount),
        merchantName: e.bankTransaction.merchantName,
        bankTransactionId: e.bankTransactionId,
        vendorId: e.vendorId,
        vendorTradeName: e.vendor.tradeName,
        settlementKind: e.settlementKind,
        userMessage:
          e.settlementKind === ArSettlementKind.ADVANCE_RECEIVED
            ? buildAdvanceReceivedUserMessage({
                tradeName: e.vendor.tradeName,
                amount: decimalToNumber(e.amount),
              })
            : buildArCollectionUserMessage({
                tradeName: e.vendor.tradeName,
                amount: decimalToNumber(e.amount),
              }),
      })),
    };
  }

  async confirmArCollection(
    arCollectionEventId: string,
    corporationId: string,
    actorUserId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const existing = await this.prisma.arCollectionEvent.findFirst({
      where: { id: arCollectionEventId, corporationId },
      include: { vendor: true },
    });

    if (!existing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '매출대금 입금 건을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { arCollectionEventId },
      );
    }

    if (existing.status === ArCollectionEventStatus.POSTED) {
      let journal = await this.prisma.journalEntry.findUnique({
        where: { arCollectionEventId },
      });
      if (!journal) {
        journal = await this.prisma.$transaction(async (tx) =>
          this.settlementJournal.createArSettlementJournal(tx, existing),
        );
      }
      void this.closingReadiness.triggerEvaluateForDate(
        corporationId,
        existing.paymentDate,
        actorUserId,
      );
      return {
        arCollectionEvent: existing,
        journalEntryId: journal.id,
        idempotent: true,
      };
    }

    await this.assertLedgerMonthOpenForDate(corporationId, existing.paymentDate);

    const result = await this.prisma.$transaction(async (tx) => {
      const posted = await tx.arCollectionEvent.update({
        where: { id: arCollectionEventId },
        data: {
          status: ArCollectionEventStatus.POSTED,
          confirmedAt: new Date(),
          confirmedByUserId: actorUserId,
          postedAt: new Date(),
        },
      });

      const journal = await this.settlementJournal.createArSettlementJournal(
        tx,
        posted,
      );

      return { arCollectionEvent: posted, journalEntryId: journal.id };
    });

    void this.closingReadiness.triggerEvaluateForDate(
      corporationId,
      result.arCollectionEvent.paymentDate,
      actorUserId,
    );

    return { ...result, idempotent: false };
  }

  async getArReceivableBalance(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const { total, byVendor } = await computeArReceivableBalances(
      this.prisma,
      corporationId,
    );
    return { arReceivableBalance: total, byVendor };
  }

  async getArAdvanceReceivedBalance(
    corporationId: string,
    actorUserId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const { total, byVendor } = await computeArAdvanceReceivedBalances(
      this.prisma,
      corporationId,
    );
    return { arAdvanceReceivedBalance: total, byVendor };
  }

  async listMisclassifiedBankExpenses(
    corporationId: string,
    actorUserId: string,
    year?: number,
    month?: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const range =
      year != null && month != null ? parseMonthRange(year, month) : null;

    const txs = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceType: TransactionSourceType.BANK_CSV,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
        ...(range
          ? {
              transactionDate: {
                gte: range.start,
                lt: range.endExclusive,
              },
            }
          : {}),
      },
      include: {
        journalEntry: { include: { lines: true } },
      },
      orderBy: { transactionDate: 'desc' },
    });

    const items = txs
      .filter((tx) =>
        isMisclassifiedBankCardExpenseRow({
          sourceType: tx.sourceType,
          status: tx.status,
          processingKind: tx.processingKind,
          merchantName: tx.merchantName,
          amount: decimalToNumber(tx.amount),
          journalLines: tx.journalEntry?.lines ?? [],
        }),
      )
      .map((tx) =>
        toMisclassifiedBankExpenseCandidate({
          transactionId: tx.id,
          transactionDate: tx.transactionDate,
          merchantName: tx.merchantName,
          amount: decimalToNumber(tx.amount),
          journalLines: tx.journalEntry?.lines ?? [],
        }),
      );

    return {
      items: items.map((item) => ({
        ...item,
        transactionDate: item.transactionDate.toISOString(),
      })),
      count: items.length,
    };
  }

  async repairMisclassifiedBankExpense(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const txRow = await this.prisma.transactionRaw.findFirst({
      where: { id: transactionId, corporationId },
      include: { journalEntry: { include: { lines: true } } },
    });

    if (!txRow) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '거래를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { transactionId },
      );
    }

    if (
      !isMisclassifiedBankCardExpenseRow({
        sourceType: txRow.sourceType,
        status: txRow.status,
        processingKind: txRow.processingKind,
        merchantName: txRow.merchantName,
        amount: decimalToNumber(txRow.amount),
        journalLines: txRow.journalEntry?.lines ?? [],
      })
    ) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '카드값 오분류 수리 대상이 아닙니다.',
        HttpStatus.BAD_REQUEST,
        { transactionId },
      );
    }

    await this.assertLedgerMonthOpenForDate(corporationId, txRow.transactionDate);

    const settlementAmount = classifyCardSettlementCandidate({
      sourceType: txRow.sourceType,
      merchantName: txRow.merchantName,
      amount: decimalToNumber(txRow.amount),
    }).settlementAmount;

    const result = await this.prisma.$transaction(async (tx) => {
      if (txRow.journalEntry) {
        await tx.journalEntryLine.deleteMany({
          where: { journalEntryId: txRow.journalEntry.id },
        });
        await tx.journalEntry.delete({ where: { id: txRow.journalEntry.id } });
      }

      await tx.transactionRaw.update({
        where: { id: transactionId },
        data: {
          processingKind: TransactionProcessingKind.BANK_SETTLEMENT_CANDIDATE,
          accountTitle: null,
          subAccountTitle: null,
          vatStatus: null,
          vatAmount: null,
        },
      });

      await this.stateMachine.transition({
        entityType: StateEntityType.TRANSACTION_RAW,
        entityId: transactionId,
        corporationId,
        toStatus: TransactionStatus.NEED_REVIEW,
        actorUserId,
        reason: 'misclassified_bank_card_expense:repair',
        metadata: { transactionId },
        tx,
      });

      const settlementMatch = await this.resolveBankCardSettlementForRepair(
        tx,
        corporationId,
        txRow,
      );

      const existingEvent = await tx.paymentEvent.findFirst({
        where: { bankTransactionId: transactionId },
      });

      const paymentEventData = {
        status: PaymentEventStatus.CANDIDATE,
        amount: new Prisma.Decimal(settlementAmount),
        cardIssuerKey: settlementMatch.cardIssuerKey,
        paymentCardId: settlementMatch.paymentCardId,
        subAccountTitle: settlementMatch.subAccountTitle,
      };

      if (existingEvent) {
        if (existingEvent.status === PaymentEventStatus.VOID) {
          await tx.paymentEvent.update({
            where: { id: existingEvent.id },
            data: paymentEventData,
          });
        }
      } else {
        await tx.paymentEvent.create({
          data: {
            corporationId,
            kind: PaymentEventKind.CARD_SETTLEMENT,
            bankTransactionId: transactionId,
            paymentDate: txRow.transactionDate,
            ...paymentEventData,
          },
        });
      }

      return { transactionId, repaired: true };
    });

    void this.closingReadiness.triggerEvaluateForDate(
      corporationId,
      txRow.transactionDate,
      actorUserId,
    );

    return result;
  }

  async batchRepairMisclassifiedProposal(
    corporationId: string,
    actorUserId: string,
    year?: number,
    month?: number,
  ) {
    const { items, count } = await this.listMisclassifiedBankExpenses(
      corporationId,
      actorUserId,
      year,
      month,
    );

    return {
      count,
      items: items.map((item) => ({
        transactionId: item.transactionId,
        merchantName: item.merchantName,
        amount: item.amount,
        transactionDate: item.transactionDate,
        repairGuide: item.repairGuide,
      })),
      confirmMessage:
        count > 0
          ? `${count}건의 통장 카드대금을 카드값 납부 흐름으로 되돌릴까요?`
          : '수리할 오분류 건이 없습니다.',
    };
  }

  async batchRepairMisclassifiedConfirm(
    corporationId: string,
    actorUserId: string,
    year?: number,
    month?: number,
  ) {
    if (year != null && month != null) {
      await this.closingMonthGuard.assertMonthOpen(corporationId, year, month);
    }

    const { items } = await this.listMisclassifiedBankExpenses(
      corporationId,
      actorUserId,
      year,
      month,
    );

    const repaired: string[] = [];
    const failed: Array<{ transactionId: string; message: string }> = [];

    for (const item of items) {
      try {
        await this.repairMisclassifiedBankExpense(
          item.transactionId,
          corporationId,
          actorUserId,
        );
        repaired.push(item.transactionId);
      } catch (error) {
        failed.push({
          transactionId: item.transactionId,
          message: error instanceof Error ? error.message : 'repair_failed',
        });
      }
    }

    return { repairedCount: repaired.length, repaired, failed };
  }

  private async getReconciliationStrictMode(
    corporationId: string,
  ): Promise<boolean> {
    const profile = await this.prisma.corporateMetaProfile.findUnique({
      where: { corporationId },
      select: { reconciliationStrictMode: true },
    });
    return profile?.reconciliationStrictMode ?? false;
  }

  private async resolveBankCardSettlementForRepair(
    tx: PrismaTx,
    corporationId: string,
    txRow: {
      merchantName: string;
      amount: unknown;
      rawPayload: unknown;
      sourceFileId: string | null;
    },
  ): Promise<{
    cardIssuerKey: string;
    paymentCardId: string | null;
    subAccountTitle: string | null;
  }> {
    const registeredCards = await tx.corporationPaymentCard.findMany({
      where: { corporationId, isActive: true },
      select: {
        id: true,
        cardType: true,
        issuerKey: true,
        issuerName: true,
        cardNumberLast4: true,
        linkedBankAccountId: true,
        isActive: true,
      },
    });

    const sourceFile = txRow.sourceFileId
      ? await tx.uploadedFile.findUnique({
          where: { id: txRow.sourceFileId },
          select: { corporationBankAccountId: true },
        })
      : null;

    const action = resolveBankCardUploadAction({
      sourceType: TransactionSourceType.BANK_CSV,
      direction: getBankTransactionDirection(txRow.rawPayload),
      merchantName: txRow.merchantName ?? '',
      amount: decimalToNumber(txRow.amount),
      uploadBankAccountId: sourceFile?.corporationBankAccountId ?? null,
      registeredCards,
      rawPayload: txRow.rawPayload,
    });

    if (action.kind !== 'BANK_SETTLEMENT_CANDIDATE') {
      return {
        cardIssuerKey: 'unknown',
        paymentCardId: null,
        subAccountTitle: null,
      };
    }

    const card = await tx.corporationPaymentCard.findFirst({
      where: { id: action.matchedCardId, corporationId, isActive: true },
      select: {
        payableSubAccountTitle: true,
        issuerName: true,
      },
    });

    return {
      cardIssuerKey: action.issuerKey,
      paymentCardId: action.matchedCardId,
      subAccountTitle: card
        ? resolvePayableSubAccountTitleForCard(card)
        : null,
    };
  }

  private async countMisclassifiedBankExpenses(
    corporationId: string,
    range: ReturnType<typeof parseMonthRange>,
  ): Promise<number> {
    const txs = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceType: TransactionSourceType.BANK_CSV,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
        transactionDate: { gte: range.start, lt: range.endExclusive },
      },
      include: {
        journalEntry: { include: { lines: true } },
      },
    });

    let count = 0;
    for (const tx of txs) {
      if (
        isMisclassifiedBankCardExpenseRow({
          sourceType: tx.sourceType,
          status: tx.status,
          processingKind: tx.processingKind,
          merchantName: tx.merchantName,
          amount: decimalToNumber(tx.amount),
          journalLines: tx.journalEntry?.lines ?? [],
        })
      ) {
        count += 1;
      }
    }
    return count;
  }

  async getCardPayableBalance(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const { total, byCard } =
      await this.computeCardPayableBalances(corporationId);
    return { cardPayableBalance: total, byCard };
  }

  async listApPaymentCandidates(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.resyncBankApSettlementForMonth(corporationId, year, month);
    const range = parseMonthRange(year, month);

    const events = await this.prisma.apPaymentEvent.findMany({
      where: {
        corporationId,
        paymentDate: { gte: range.start, lt: range.endExclusive },
        status: ApPaymentEventStatus.CANDIDATE,
      },
      include: {
        vendor: { select: { tradeName: true, businessNumber: true } },
        bankTransaction: {
          select: {
            id: true,
            merchantName: true,
            transactionDate: true,
            amount: true,
          },
        },
      },
      orderBy: { paymentDate: 'desc' },
    });

    return {
      monthKey: range.monthKey,
      items: events.map((e) => ({
        id: e.id,
        status: e.status,
        paymentDate: e.paymentDate,
        amount: decimalToNumber(e.amount),
        merchantName: e.bankTransaction.merchantName,
        bankTransactionId: e.bankTransactionId,
        vendorId: e.vendorId,
        vendorTradeName: e.vendor.tradeName,
        settlementKind: e.settlementKind,
        userMessage:
          e.settlementKind === ApSettlementKind.PREPAID
            ? buildPrepaidUserMessage({
                tradeName: e.vendor.tradeName,
                amount: decimalToNumber(e.amount),
              })
            : buildApPaymentUserMessage({
                tradeName: e.vendor.tradeName,
                amount: decimalToNumber(e.amount),
              }),
      })),
    };
  }

  async confirmApPayment(
    apPaymentEventId: string,
    corporationId: string,
    actorUserId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const existing = await this.prisma.apPaymentEvent.findFirst({
      where: { id: apPaymentEventId, corporationId },
      include: { vendor: true },
    });

    if (!existing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '미지급금 지급 건을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { apPaymentEventId },
      );
    }

    if (existing.status === ApPaymentEventStatus.POSTED) {
      const journal = await this.prisma.journalEntry.findUnique({
        where: { apPaymentEventId },
      });
      void this.closingReadiness.triggerEvaluateForDate(
        corporationId,
        existing.paymentDate,
        actorUserId,
      );
      return {
        apPaymentEvent: existing,
        journalEntryId: journal?.id ?? null,
        idempotent: true,
      };
    }

    await this.assertLedgerMonthOpenForDate(corporationId, existing.paymentDate);

    const result = await this.prisma.$transaction(async (tx) => {
      const posted = await tx.apPaymentEvent.update({
        where: { id: apPaymentEventId },
        data: {
          status: ApPaymentEventStatus.POSTED,
          confirmedAt: new Date(),
          confirmedByUserId: actorUserId,
          postedAt: new Date(),
        },
      });

      const journal = await this.settlementJournal.createApSettlementJournal(
        tx,
        posted,
      );

      return { apPaymentEvent: posted, journalEntryId: journal.id };
    });

    void this.closingReadiness.triggerEvaluateForDate(
      corporationId,
      result.apPaymentEvent.paymentDate,
      actorUserId,
    );

    return { ...result, idempotent: false };
  }

  async getApPayableBalance(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const { total, byVendor } = await computeApPayableBalances(
      this.prisma,
      corporationId,
    );
    return { apPayableBalance: total, byVendor };
  }

  private async computeCardPayableBalance(corporationId: string): Promise<number> {
    const { total } = await this.computeCardPayableBalances(corporationId);
    return total;
  }

  private async computeCardPayableBalances(corporationId: string): Promise<{
    total: number;
    byCard: Array<{
      paymentCardId: string;
      issuerName: string;
      subAccountTitle: string;
      balance: number;
    }>;
  }> {
    const lines = await this.prisma.journalEntryLine.findMany({
      where: {
        accountTitle: '카드미지급금',
        journalEntry: {
          corporationId,
          status: JournalEntryStatus.CONFIRMED,
        },
      },
      select: { side: true, amount: true, subAccountTitle: true },
    });

    const bySub = new Map<string, { credit: number; debit: number }>();
    for (const l of lines) {
      const key = l.subAccountTitle?.trim() || '법인카드';
      const bucket = bySub.get(key) ?? { credit: 0, debit: 0 };
      const amt = decimalToNumber(l.amount);
      if (l.side === JournalLineSide.CREDIT) bucket.credit += amt;
      else bucket.debit += amt;
      bySub.set(key, bucket);
    }

    const cards = await this.prisma.corporationPaymentCard.findMany({
      where: {
        corporationId,
        cardType: CorporationCardType.CREDIT,
        isActive: true,
      },
      select: {
        id: true,
        issuerName: true,
        payableSubAccountTitle: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const byCard: Array<{
      paymentCardId: string;
      issuerName: string;
      subAccountTitle: string;
      balance: number;
    }> = [];

    let total = 0;
    const matchedSubs = new Set<string>();

    for (const card of cards) {
      const sub =
        card.payableSubAccountTitle?.trim() ??
        buildPayableSubAccountTitle(card.issuerName);
      matchedSubs.add(sub);
      const bucket = bySub.get(sub) ?? { credit: 0, debit: 0 };
      const balance = bucket.credit - bucket.debit;
      total += balance;
      byCard.push({
        paymentCardId: card.id,
        issuerName: card.issuerName,
        subAccountTitle: sub,
        balance,
      });
    }

    for (const [sub, bucket] of bySub) {
      if (matchedSubs.has(sub)) continue;
      const balance = bucket.credit - bucket.debit;
      total += balance;
      byCard.push({
        paymentCardId: '',
        issuerName: sub,
        subAccountTitle: sub,
        balance,
      });
    }

    return { total, byCard };
  }

  /** C-a: 확인 시 출금액 전액·출금월 1줄 자동 (사용자 분할 입력 없음) */
  private async replaceAllocationsInTx(
    tx: PrismaTx,
    corporationId: string,
    paymentEventId: string,
    paymentDate: Date,
    amount: number,
  ): Promise<void> {
    const lines = buildDefaultSettlementAllocations(paymentDate, amount);
    await this.writeAllocationsInTx(tx, corporationId, paymentEventId, lines);
  }

  private async writeAllocationsInTx(
    tx: PrismaTx,
    corporationId: string,
    paymentEventId: string,
    lines: Array<
      SettlementAllocationLine & {
        paymentCardId?: string;
        billingPeriodKey?: string;
      }
    >,
  ): Promise<void> {
    await tx.paymentAllocation.deleteMany({ where: { paymentEventId } });
    for (const line of lines) {
      await tx.paymentAllocation.create({
        data: {
          paymentEventId,
          corporationId,
          attributionType: AllocationAttributionType.CALENDAR_MONTH,
          year: line.year,
          month: line.month,
          amount: new Prisma.Decimal(line.amount),
          paymentCardId: line.paymentCardId ?? null,
          billingPeriodKey: line.billingPeriodKey ?? null,
        },
      });
    }
  }

  private async loadBankTransactionContext(
    tx: PrismaTx,
    bankTransactionId: string,
  ) {
    const bankTransaction = await tx.transactionRaw.findUnique({
      where: { id: bankTransactionId },
      select: {
        merchantName: true,
        rawPayload: true,
        sourceFile: { select: { corporationBankAccountId: true } },
      },
    });

    return {
      merchantName: bankTransaction?.merchantName ?? null,
      rawPayload: bankTransaction?.rawPayload ?? null,
      sourceFile: bankTransaction?.sourceFile ?? null,
    };
  }

  private async ensureDefaultAllocations(event: {
    id: string;
    corporationId: string;
    paymentDate: Date;
    amount: unknown;
  }): Promise<void> {
    const count = await this.prisma.paymentAllocation.count({
      where: { paymentEventId: event.id },
    });
    if (count > 0) return;

    await this.prisma.$transaction(async (tx) => {
      await this.replaceAllocationsInTx(
        tx,
        event.corporationId,
        event.id,
        event.paymentDate,
        decimalToNumber(event.amount),
      );
    });
  }
}
