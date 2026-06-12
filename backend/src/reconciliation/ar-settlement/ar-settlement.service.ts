import { Injectable } from '@nestjs/common';
import {
  ArCollectionEventStatus,
  ArSettlementKind,
  Prisma,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
  UploadType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  getBankTransactionDirection,
  resolveBankIssuerMatchText,
} from '../card-settlement/bank-card-upload-routing';
import { extractSalesRepresentativeFromRawPayload } from '../ap-occurrence/hometax-trade-name.util';
import { parseMonthRange } from '../../closing/closing-month.util';
import {
  decimalToWholeWon,
  computeArReceivableBalances,
} from './ar-receivable-balance.util';
import {
  assignSameBankTextSiblingAdvance,
  assignVendorDepositKinds,
  pickAmountOnlyUnnamedArMatch,
  resolveNamedVendorCollectionKind,
  resolveVendorByBankText,
  toMonthKey,
  type ArBankDepositMatchInput,
  type ArVendorMatchCandidate,
  type BankDepositRow,
  type DepositSettlementAssignment,
} from './ar-payment-matching.util';

const AR_DEPOSIT_PROCESSING_KINDS: TransactionProcessingKind[] = [
  TransactionProcessingKind.BANK_DUPLICATE_IGNORED,
  TransactionProcessingKind.AR_COLLECTION_CANDIDATE,
  TransactionProcessingKind.ADVANCE_RECEIVED_CANDIDATE,
  TransactionProcessingKind.EXPENSE_OCCURRENCE,
];

@Injectable()
export class ArSettlementService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * BANK_CSV 파싱 직후: 입금 중 Vendor·매출채권 잔액 매칭 → AR_COLLECTION / ADVANCE_RECEIVED 후보.
   */
  async classifyArCollectionsForUpload(
    corporationId: string,
    uploadedFileId: string,
  ): Promise<{ updated: number }> {
    const uploadedFile = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadedFileId, corporationId },
      select: { uploadType: true },
    });

    if (!uploadedFile || uploadedFile.uploadType !== UploadType.BANK_CSV) {
      return { updated: 0 };
    }

    const vendors = await this.prisma.vendor.findMany({
      where: { corporationId, isActive: true },
      select: {
        id: true,
        tradeName: true,
        businessNumber: true,
        aliases: true,
      },
    });

    const { byVendor } = await computeArReceivableBalances(
      this.prisma,
      corporationId,
    );
    const balanceByVendorId = new Map(
      byVendor.map((v) => [v.vendorId, v.balance]),
    );

    const arOccurrenceRows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        processingKind: TransactionProcessingKind.AR_OCCURRENCE,
        vendorId: { not: null },
      },
      select: { vendorId: true, rawPayload: true, transactionDate: true },
    });
    const representativeByVendorId = new Map<string, string[]>();
    const occurrenceMonthKeysByVendorId = new Map<string, Set<number>>();
    for (const arRow of arOccurrenceRows) {
      if (!arRow.vendorId) continue;
      const monthKey = toMonthKey(arRow.transactionDate);
      const months =
        occurrenceMonthKeysByVendorId.get(arRow.vendorId) ?? new Set<number>();
      months.add(monthKey);
      occurrenceMonthKeysByVendorId.set(arRow.vendorId, months);

      const rep = extractSalesRepresentativeFromRawPayload(
        (arRow.rawPayload ?? {}) as Record<string, unknown>,
      );
      if (!rep) continue;
      const list = representativeByVendorId.get(arRow.vendorId) ?? [];
      if (!list.includes(rep)) list.push(rep);
      representativeByVendorId.set(arRow.vendorId, list);
    }

    for (const vendor of vendors) {
      const reps = representativeByVendorId.get(vendor.id) ?? [];
      const toAdd = reps.filter(
        (r) => r !== vendor.tradeName && !vendor.aliases.includes(r),
      );
      if (toAdd.length === 0) continue;
      const aliases = [...vendor.aliases, ...toAdd];
      await this.prisma.vendor.update({
        where: { id: vendor.id },
        data: { aliases },
      });
      vendor.aliases = aliases;
    }

    const vendorCandidates: ArVendorMatchCandidate[] = vendors.map((vendor) => ({
      vendorId: vendor.id,
      tradeName: vendor.tradeName,
      aliases: [
        ...vendor.aliases,
        ...(representativeByVendorId.get(vendor.id) ?? []),
      ],
      balance: balanceByVendorId.get(vendor.id) ?? 0,
      occurrenceMonthKeys: [
        ...(occurrenceMonthKeysByVendorId.get(vendor.id) ?? []),
      ],
    }));

    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: uploadedFileId,
        sourceType: TransactionSourceType.BANK_CSV,
        status: {
          in: [
            TransactionStatus.RAW,
            TransactionStatus.NEED_REVIEW,
            TransactionStatus.USER_CONFIRMED,
          ],
        },
        processingKind: { in: AR_DEPOSIT_PROCESSING_KINDS },
      },
      select: {
        id: true,
        merchantName: true,
        amount: true,
        transactionDate: true,
        rawPayload: true,
        processingKind: true,
      },
    });

    const eligibleRows: Array<{
      row: (typeof rows)[number];
      bankMatchText: string;
      amount: number;
    }> = [];

    for (const row of rows) {
      const direction = getBankTransactionDirection(row.rawPayload);
      if (direction !== 'DEPOSIT') continue;

      eligibleRows.push({
        row,
        bankMatchText: resolveBankIssuerMatchText(
          row.merchantName ?? '',
          row.rawPayload,
        ),
        amount: Math.abs(decimalToWholeWon(row.amount)),
      });
    }

    const depositInputs: BankDepositRow[] = eligibleRows.map((e) => ({
      rowId: e.row.id,
      bankText: e.bankMatchText,
      amount: e.amount,
      paymentDate: e.row.transactionDate,
    }));

    const assignmentByRowId = new Map<string, DepositSettlementAssignment>();
    const assignedRowIds = new Set<string>();

    for (const vendor of vendorCandidates) {
      const initialBalance = balanceByVendorId.get(vendor.vendorId) ?? 0;
      const vendorAssignments = assignVendorDepositKinds(
        depositInputs.filter((d) => !assignedRowIds.has(d.rowId)),
        vendor,
        initialBalance,
      );
      for (const a of vendorAssignments) {
        assignmentByRowId.set(a.rowId, a);
        assignedRowIds.add(a.rowId);
      }
    }

    const buildLiveCandidates = (): ArVendorMatchCandidate[] => {
      const collectedInBatch = new Map<string, number>();
      for (const a of assignmentByRowId.values()) {
        if (a.kind !== 'AR_COLLECTION') continue;
        const d = depositInputs.find((row) => row.rowId === a.rowId);
        if (!d) continue;
        collectedInBatch.set(
          a.vendorId,
          (collectedInBatch.get(a.vendorId) ?? 0) + d.amount,
        );
      }
      return vendorCandidates.map((v) => ({
        ...v,
        balance: Math.max(
          0,
          (balanceByVendorId.get(v.vendorId) ?? 0) -
            (collectedInBatch.get(v.vendorId) ?? 0),
        ),
      }));
    };

    const bankInput = (entry: (typeof eligibleRows)[number]): ArBankDepositMatchInput => ({
      bankText: entry.bankMatchText,
      amount: entry.amount,
      paymentDate: entry.row.transactionDate,
    });

    for (const entry of eligibleRows) {
      if (assignedRowIds.has(entry.row.id)) continue;

      const live = buildLiveCandidates();
      const namedVendor = resolveVendorByBankText(entry.bankMatchText, live);

      if (namedVendor) {
        const batchCollectionForVendor =
          [...assignmentByRowId.values()].some(
            (a) =>
              a.vendorId === namedVendor.vendorId && a.kind === 'AR_COLLECTION',
          ) ||
          (await this.hasArCollectionCandidateInUpload(
            corporationId,
            uploadedFileId,
            namedVendor.vendorId,
          )) ||
          (await this.hasPostedArCollectionForVendorInMonth(
            corporationId,
            namedVendor.vendorId,
            entry.row.transactionDate,
          ));

        const kind = resolveNamedVendorCollectionKind(
          bankInput(entry),
          namedVendor,
          batchCollectionForVendor,
        );
        if (kind) {
          assignmentByRowId.set(entry.row.id, {
            rowId: entry.row.id,
            vendorId: namedVendor.vendorId,
            kind,
          });
          assignedRowIds.add(entry.row.id);
        }
        continue;
      }

      const amountOnlyVendor = pickAmountOnlyUnnamedArMatch(
        bankInput(entry),
        live,
      );
      if (!amountOnlyVendor) continue;

      assignmentByRowId.set(entry.row.id, {
        rowId: entry.row.id,
        vendorId: amountOnlyVendor.vendorId,
        kind: 'AR_COLLECTION',
      });
      assignedRowIds.add(entry.row.id);
    }

    const siblingAdvance = assignSameBankTextSiblingAdvance(
      depositInputs,
      [...assignmentByRowId.values()],
    );
    for (const a of siblingAdvance) {
      if (assignmentByRowId.has(a.rowId)) continue;
      assignmentByRowId.set(a.rowId, a);
      assignedRowIds.add(a.rowId);
    }

    let updated = 0;

    for (const entry of eligibleRows) {
      const assignment = assignmentByRowId.get(entry.row.id);
      if (!assignment) continue;

      const vendorRecord = vendors.find((v) => v.id === assignment.vendorId);
      if (!vendorRecord) continue;

      let settlementKind =
        assignment.kind === 'ADVANCE_RECEIVED'
          ? ArSettlementKind.ADVANCE_RECEIVED
          : ArSettlementKind.AR_COLLECTION;

      let processingKind =
        settlementKind === ArSettlementKind.ADVANCE_RECEIVED
          ? TransactionProcessingKind.ADVANCE_RECEIVED_CANDIDATE
          : TransactionProcessingKind.AR_COLLECTION_CANDIDATE;

      const existing = await this.prisma.arCollectionEvent.findFirst({
        where: { bankTransactionId: entry.row.id },
      });

      if (
        existing &&
        existing.status !== ArCollectionEventStatus.CANDIDATE
      ) {
        continue;
      }

      const txPatch = {
        processingKind,
        status: TransactionStatus.RAW,
        accountTitle: null,
        subAccountTitle: null,
        suggestedAccountTitle: null,
        suggestedSubAccountTitle: null,
        suggestedVatStatus: null,
        vatStatus: null,
      };

      if (existing) {
        const vendorArBalance = balanceByVendorId.get(assignment.vendorId) ?? 0;
        if (
          existing.settlementKind === ArSettlementKind.ADVANCE_RECEIVED &&
          settlementKind === ArSettlementKind.AR_COLLECTION &&
          vendorArBalance === 0
        ) {
          settlementKind = ArSettlementKind.ADVANCE_RECEIVED;
          processingKind = TransactionProcessingKind.ADVANCE_RECEIVED_CANDIDATE;
        }

        const needsRepair =
          existing.settlementKind !== settlementKind ||
          existing.vendorId !== assignment.vendorId;

        if (!needsRepair) {
          const currentTx = await this.prisma.transactionRaw.findUnique({
            where: { id: entry.row.id },
            select: { processingKind: true },
          });
          const needsTxSync = currentTx?.processingKind !== processingKind;
          await this.prisma.$transaction(async (tx) => {
            await tx.transactionReviewQuestion.deleteMany({
              where: { transactionId: entry.row.id },
            });
            await tx.transactionRaw.update({
              where: { id: entry.row.id },
              data: { ...txPatch, processingKind },
            });
          });
          if (needsTxSync) {
            updated += 1;
          }
          continue;
        }

        await this.prisma.$transaction(async (tx) => {
          await tx.transactionReviewQuestion.deleteMany({
            where: { transactionId: entry.row.id },
          });
          await tx.transactionRaw.update({
            where: { id: entry.row.id },
            data: { ...txPatch, processingKind },
          });
          await tx.arCollectionEvent.update({
            where: { id: existing.id },
            data: {
              vendorId: assignment.vendorId,
              settlementKind,
              amount: entry.row.amount,
              paymentDate: entry.row.transactionDate,
              subAccountTitle: vendorRecord.tradeName.trim(),
            },
          });
        });
        updated += 1;
        continue;
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.transactionReviewQuestion.deleteMany({
          where: { transactionId: entry.row.id },
        });

        await tx.transactionRaw.update({
          where: { id: entry.row.id },
          data: { ...txPatch, processingKind },
        });

        await tx.arCollectionEvent.create({
          data: {
            corporationId,
            vendorId: assignment.vendorId,
            bankTransactionId: entry.row.id,
            status: ArCollectionEventStatus.CANDIDATE,
            settlementKind,
            paymentDate: entry.row.transactionDate,
            amount: entry.row.amount,
            subAccountTitle: vendorRecord.tradeName.trim(),
          },
        });
      });

      updated += 1;
    }

    return { updated };
  }

  private async hasArCollectionCandidateInUpload(
    corporationId: string,
    uploadedFileId: string,
    vendorId: string,
  ): Promise<boolean> {
    const hit = await this.prisma.arCollectionEvent.findFirst({
      where: {
        corporationId,
        vendorId,
        settlementKind: ArSettlementKind.AR_COLLECTION,
        bankTransaction: {
          sourceFileId: uploadedFileId,
          processingKind: TransactionProcessingKind.AR_COLLECTION_CANDIDATE,
        },
      },
      select: { id: true },
    });
    return hit != null;
  }

  /** 동월 이미 수금 확정된 Vendor → 추가 입금은 선수금 후보 */
  private async hasPostedArCollectionForVendorInMonth(
    corporationId: string,
    vendorId: string,
    paymentDate: Date,
  ): Promise<boolean> {
    const range = parseMonthRange(
      paymentDate.getUTCFullYear(),
      paymentDate.getUTCMonth() + 1,
    );
    const hit = await this.prisma.arCollectionEvent.findFirst({
      where: {
        corporationId,
        vendorId,
        settlementKind: ArSettlementKind.AR_COLLECTION,
        status: ArCollectionEventStatus.POSTED,
        paymentDate: { gte: range.start, lt: range.endExclusive },
      },
      select: { id: true },
    });
    return hit != null;
  }
}
