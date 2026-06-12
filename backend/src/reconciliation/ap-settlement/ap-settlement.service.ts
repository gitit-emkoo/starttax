import { Injectable } from '@nestjs/common';
import {
  ApSettlementKind,
  ApPaymentEventStatus,
  Prisma,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
  UploadType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  getBankTransactionDirection,
  resolveBankCardUploadAction,
  resolveBankIssuerMatchText,
} from '../card-settlement/bank-card-upload-routing';
import { extractRepresentativeFromRawPayload } from '../ap-occurrence/hometax-trade-name.util';
import {
  decimalToWholeWon,
  computeVendorSettlementBalances,
} from './ap-payable-balance.util';
import {
  assignSameBankTextSiblingPrepaid,
  assignVendorWithdrawalKinds,
  pickAmountOnlyUnnamedApMatch,
  resolveNamedVendorSettlementKind,
  resolveVendorByBankText,
  toMonthKey,
  type ApBankPaymentMatchInput,
  type ApVendorMatchCandidate,
  type BankWithdrawalRow,
  type WithdrawalSettlementAssignment,
} from './ap-payment-matching.util';

@Injectable()
export class ApSettlementService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * BANK_CSV 파싱 직후: 카드 정산 후 남은 출금 중 Vendor·미지급금 잔액 매칭 → AP_PAYMENT_CANDIDATE.
   */
  async classifyApPaymentsForUpload(
    corporationId: string,
    uploadedFileId: string,
  ): Promise<{ updated: number }> {
    const uploadedFile = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadedFileId, corporationId },
      select: {
        uploadType: true,
        corporationBankAccountId: true,
      },
    });

    if (!uploadedFile || uploadedFile.uploadType !== UploadType.BANK_CSV) {
      return { updated: 0 };
    }

    const registeredCards = await this.prisma.corporationPaymentCard.findMany({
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

    const vendors = await this.prisma.vendor.findMany({
      where: { corporationId, isActive: true },
      select: {
        id: true,
        tradeName: true,
        businessNumber: true,
        aliases: true,
      },
    });

    const { byVendor } = await computeVendorSettlementBalances(
      this.prisma,
      corporationId,
    );
    const balanceByVendorId = new Map(
      byVendor.map((v) => [v.vendorId, v.balance]),
    );
    const debitAccountByVendorId = new Map(
      byVendor.map((v) => [v.vendorId, v.debitAccountTitle]),
    );

    const apOccurrenceRows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        vendorId: { not: null },
      },
      select: { vendorId: true, rawPayload: true, transactionDate: true },
    });
    const representativeByVendorId = new Map<string, string[]>();
    const occurrenceMonthKeysByVendorId = new Map<string, Set<number>>();
    for (const apRow of apOccurrenceRows) {
      if (!apRow.vendorId) continue;
      const monthKey = toMonthKey(apRow.transactionDate);
      const months =
        occurrenceMonthKeysByVendorId.get(apRow.vendorId) ?? new Set<number>();
      months.add(monthKey);
      occurrenceMonthKeysByVendorId.set(apRow.vendorId, months);

      const rep = extractRepresentativeFromRawPayload(
        (apRow.rawPayload ?? {}) as Record<string, unknown>,
      );
      if (!rep) continue;
      const list = representativeByVendorId.get(apRow.vendorId) ?? [];
      if (!list.includes(rep)) list.push(rep);
      representativeByVendorId.set(apRow.vendorId, list);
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

    const vendorCandidates: ApVendorMatchCandidate[] = vendors.map((vendor) => ({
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
        processingKind: {
          in: [
            TransactionProcessingKind.EXPENSE_OCCURRENCE,
            TransactionProcessingKind.AP_PAYMENT_CANDIDATE,
            TransactionProcessingKind.PREPAID_CANDIDATE,
          ],
        },
      },
      select: {
        id: true,
        merchantName: true,
        amount: true,
        transactionDate: true,
        rawPayload: true,
      },
    });

    const eligibleRows: Array<{
      row: (typeof rows)[number];
      bankMatchText: string;
      amount: number;
    }> = [];

    for (const row of rows) {
      const direction = getBankTransactionDirection(row.rawPayload);
      const cardAction = resolveBankCardUploadAction({
        sourceType: TransactionSourceType.BANK_CSV,
        direction,
        merchantName: row.merchantName ?? '',
        amount: Number(row.amount),
        uploadBankAccountId: uploadedFile.corporationBankAccountId,
        registeredCards,
        rawPayload: row.rawPayload,
      });

      if (cardAction.kind !== 'KEEP_EXPENSE_OCCURRENCE') {
        continue;
      }

      eligibleRows.push({
        row,
        bankMatchText: resolveBankIssuerMatchText(
          row.merchantName ?? '',
          row.rawPayload,
        ),
        amount: decimalToWholeWon(row.amount),
      });
    }

    const withdrawalInputs: BankWithdrawalRow[] = eligibleRows.map((e) => ({
      rowId: e.row.id,
      bankText: e.bankMatchText,
      amount: e.amount,
      paymentDate: e.row.transactionDate,
    }));

    const assignmentByRowId = new Map<string, WithdrawalSettlementAssignment>();
    const assignedRowIds = new Set<string>();

    for (const vendor of vendorCandidates) {
      const initialBalance = balanceByVendorId.get(vendor.vendorId) ?? 0;
      const vendorAssignments = assignVendorWithdrawalKinds(
        withdrawalInputs.filter((w) => !assignedRowIds.has(w.rowId)),
        vendor,
        initialBalance,
      );
      for (const a of vendorAssignments) {
        assignmentByRowId.set(a.rowId, a);
        assignedRowIds.add(a.rowId);
      }
    }

    const buildLiveCandidates = (): ApVendorMatchCandidate[] => {
      const apPaidInBatch = new Map<string, number>();
      for (const a of assignmentByRowId.values()) {
        if (a.kind !== 'AP_PAYMENT') continue;
        const w = withdrawalInputs.find((row) => row.rowId === a.rowId);
        if (!w) continue;
        apPaidInBatch.set(
          a.vendorId,
          (apPaidInBatch.get(a.vendorId) ?? 0) + w.amount,
        );
      }
      return vendorCandidates.map((v) => ({
        ...v,
        balance: Math.max(
          0,
          (balanceByVendorId.get(v.vendorId) ?? 0) -
            (apPaidInBatch.get(v.vendorId) ?? 0),
        ),
      }));
    };

    const bankInput = (entry: (typeof eligibleRows)[number]): ApBankPaymentMatchInput => ({
      bankText: entry.bankMatchText,
      amount: entry.amount,
      paymentDate: entry.row.transactionDate,
    });

    for (const entry of eligibleRows) {
      if (assignedRowIds.has(entry.row.id)) continue;

      const live = buildLiveCandidates();
      const namedVendor = resolveVendorByBankText(entry.bankMatchText, live);

      if (namedVendor) {
        const batchApForVendor =
          [...assignmentByRowId.values()].some(
            (a) =>
              a.vendorId === namedVendor.vendorId && a.kind === 'AP_PAYMENT',
          ) ||
          (await this.hasApPaymentCandidateInUpload(
            corporationId,
            uploadedFileId,
            namedVendor.vendorId,
          ));

        const kind = resolveNamedVendorSettlementKind(
          bankInput(entry),
          namedVendor,
          batchApForVendor,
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

      const amountOnlyVendor = pickAmountOnlyUnnamedApMatch(
        bankInput(entry),
        live,
      );
      if (!amountOnlyVendor) continue;

      assignmentByRowId.set(entry.row.id, {
        rowId: entry.row.id,
        vendorId: amountOnlyVendor.vendorId,
        kind: 'AP_PAYMENT',
      });
      assignedRowIds.add(entry.row.id);
    }

    const siblingPrepaid = assignSameBankTextSiblingPrepaid(
      withdrawalInputs,
      [...assignmentByRowId.values()],
    );
    for (const a of siblingPrepaid) {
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

      const settlementKind =
        assignment.kind === 'PREPAID'
          ? ApSettlementKind.PREPAID
          : ApSettlementKind.AP_PAYMENT;

      const processingKind =
        settlementKind === ApSettlementKind.PREPAID
          ? TransactionProcessingKind.PREPAID_CANDIDATE
          : TransactionProcessingKind.AP_PAYMENT_CANDIDATE;

      const existing = await this.prisma.apPaymentEvent.findFirst({
        where: { bankTransactionId: entry.row.id },
      });

      if (
        existing &&
        existing.status !== ApPaymentEventStatus.CANDIDATE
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
        const needsRepair =
          existing.settlementKind !== settlementKind ||
          existing.vendorId !== assignment.vendorId;

        if (!needsRepair) {
          const currentTx = await this.prisma.transactionRaw.findUnique({
            where: { id: entry.row.id },
            select: { processingKind: true },
          });
          const needsTxSync =
            currentTx?.processingKind !== processingKind;
          await this.prisma.$transaction(async (tx) => {
            await tx.transactionReviewQuestion.deleteMany({
              where: { transactionId: entry.row.id },
            });
            await tx.transactionRaw.update({
              where: { id: entry.row.id },
              data: txPatch,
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
            data: txPatch,
          });
          await tx.apPaymentEvent.update({
            where: { id: existing.id },
            data: {
              vendorId: assignment.vendorId,
              settlementKind,
              amount: entry.row.amount,
              paymentDate: entry.row.transactionDate,
              subAccountTitle: vendorRecord.tradeName.trim(),
              debitAccountTitle:
                settlementKind === ApSettlementKind.PREPAID
                  ? '선급금'
                  : (debitAccountByVendorId.get(assignment.vendorId) ??
                    '미지급금'),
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
          data: txPatch,
        });

        await tx.apPaymentEvent.create({
          data: {
            corporationId,
            vendorId: assignment.vendorId,
            bankTransactionId: entry.row.id,
            status: ApPaymentEventStatus.CANDIDATE,
            settlementKind,
            paymentDate: entry.row.transactionDate,
            amount: entry.row.amount,
            subAccountTitle: vendorRecord.tradeName.trim(),
            debitAccountTitle:
              settlementKind === ApSettlementKind.PREPAID
                ? '선급금'
                : (debitAccountByVendorId.get(assignment.vendorId) ??
                  '미지급금'),
          },
        });
      });

      updated += 1;
    }

    return { updated };
  }

  /** 같은 통장 업로드 배치에 이미 미지급 지급 후보가 있으면 잉여 출금 → 선지급 */
  private async hasApPaymentCandidateInUpload(
    corporationId: string,
    uploadedFileId: string,
    vendorId: string,
  ): Promise<boolean> {
    const hit = await this.prisma.apPaymentEvent.findFirst({
      where: {
        corporationId,
        vendorId,
        settlementKind: ApSettlementKind.AP_PAYMENT,
        bankTransaction: {
          sourceFileId: uploadedFileId,
          processingKind: TransactionProcessingKind.AP_PAYMENT_CANDIDATE,
        },
      },
      select: { id: true },
    });
    return hit != null;
  }
}
