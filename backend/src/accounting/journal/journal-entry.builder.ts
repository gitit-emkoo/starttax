import {
  JournalLineSide,
  TransactionProcessingKind,
  TransactionRaw,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import { splitVatFromTotal } from '../vat/vat-split.util';
import {
  JournalValidationCode,
  JournalValidationError,
} from './journal-validation.codes';

export interface JournalLineDraft {
  lineOrder: number;
  accountTitle: string;
  subAccountTitle: string | null;
  side: JournalLineSide;
  amount: number;
}

export interface JournalEntryPlan {
  lines: JournalLineDraft[];
  counterAccountTitle: string;
}

const INPUT_VAT_ACCOUNT = '부가세대급금';

const AP_OCCURRENCE_COUNTER = '미지급금';
const AR_OCCURRENCE_RECEIVABLE = '매출채권';
const OUTPUT_VAT_ACCOUNT = '부가세예수금';

export function isApOccurrenceSource(sourceType: TransactionSourceType): boolean {
  return (
    sourceType === TransactionSourceType.TAX_INVOICE ||
    sourceType === TransactionSourceType.HOMETAX_EXCEL ||
    sourceType === TransactionSourceType.CASH_RECEIPT
  );
}

export function resolveCounterAccount(
  sourceType: TransactionSourceType,
  processingKind?: TransactionProcessingKind,
): string | null {
  if (processingKind === TransactionProcessingKind.AP_OCCURRENCE) {
    return AP_OCCURRENCE_COUNTER;
  }
  if (processingKind === TransactionProcessingKind.AR_OCCURRENCE) {
    return AR_OCCURRENCE_RECEIVABLE;
  }
  if (processingKind === TransactionProcessingKind.CARD_SALES_OCCURRENCE) {
    return AR_OCCURRENCE_RECEIVABLE;
  }

  switch (sourceType) {
    case TransactionSourceType.CARD_CSV:
      return '카드미지급금';
    case TransactionSourceType.BANK_CSV:
      return '보통예금';
    case TransactionSourceType.HOMETAX_EXCEL:
    case TransactionSourceType.TAX_INVOICE:
    case TransactionSourceType.CASH_RECEIPT:
      return AP_OCCURRENCE_COUNTER;
    case TransactionSourceType.MANUAL_INPUT:
    case TransactionSourceType.PAPER_TAX_INVOICE:
    case TransactionSourceType.SIMPLE_RECEIPT:
    default:
      return '가수금';
  }
}

function toWholeWon(value: unknown): number {
  if (value == null) {
    return 0;
  }
  if (typeof value === 'number') {
    return Math.round(value);
  }
  if (typeof value === 'object' && value !== null && 'toNumber' in value) {
    return Math.round((value as { toNumber: () => number }).toNumber());
  }
  return Math.round(Number(value));
}

export function buildJournalEntryPlan(
  transaction: TransactionRaw,
): JournalEntryPlan {
  if (transaction.processingKind === TransactionProcessingKind.AR_OCCURRENCE) {
    return buildArOccurrenceJournalEntryPlan(transaction);
  }

  if (
    transaction.processingKind === TransactionProcessingKind.CARD_SALES_OCCURRENCE
  ) {
    return buildArOccurrenceJournalEntryPlan(transaction);
  }

  if (!transaction.accountTitle?.trim()) {
    throw new JournalValidationError(
      JournalValidationCode.ACCOUNT_TITLE_MISSING,
      '확정 계정과목이 없습니다.',
    );
  }
  if (!transaction.subAccountTitle?.trim()) {
    throw new JournalValidationError(
      JournalValidationCode.SUB_ACCOUNT_MISSING,
      '확정 보조계정(sub_account)이 없습니다.',
    );
  }
  if (!transaction.vatStatus) {
    throw new JournalValidationError(
      JournalValidationCode.VAT_STATUS_MISSING,
      '부가세 상태(vat_status)가 없습니다.',
    );
  }

  const counterAccountTitle = resolveCounterAccount(
    transaction.sourceType,
    transaction.processingKind,
  );
  if (!counterAccountTitle?.trim()) {
    throw new JournalValidationError(
      JournalValidationCode.COUNTER_ACCOUNT_MISSING,
      '상대계정을 결정할 수 없습니다.',
    );
  }

  const accountTitle = transaction.accountTitle.trim();
  const subAccountTitle = transaction.subAccountTitle.trim();
  const totalAmount = Math.abs(toWholeWon(transaction.amount));
  const explicitVat =
    transaction.vatAmount != null
      ? Math.abs(toWholeWon(transaction.vatAmount))
      : null;

  const lines = buildLinesForVatStatus({
    accountTitle,
    subAccountTitle,
    counterAccountTitle,
    vatStatus: transaction.vatStatus,
    totalAmount,
    explicitVat,
  });

  assertBalanced(lines);

  return { lines, counterAccountTitle };
}

/** 매출 세금계산서 발생 — 차변 매출채권 / 대변 매출(+부가세예수금) */
export function buildArOccurrenceJournalEntryPlan(
  transaction: TransactionRaw,
): JournalEntryPlan {
  if (!transaction.accountTitle?.trim()) {
    throw new JournalValidationError(
      JournalValidationCode.ACCOUNT_TITLE_MISSING,
      '확정 계정과목이 없습니다.',
    );
  }
  if (!transaction.subAccountTitle?.trim()) {
    throw new JournalValidationError(
      JournalValidationCode.SUB_ACCOUNT_MISSING,
      '확정 보조계정(sub_account)이 없습니다.',
    );
  }
  if (!transaction.vatStatus) {
    throw new JournalValidationError(
      JournalValidationCode.VAT_STATUS_MISSING,
      '부가세 상태(vat_status)가 없습니다.',
    );
  }

  const revenueAccount = transaction.accountTitle.trim();
  const subAccountTitle = transaction.subAccountTitle.trim();
  const totalAmount = Math.abs(toWholeWon(transaction.amount));
  const explicitVat =
    transaction.vatAmount != null
      ? Math.abs(toWholeWon(transaction.vatAmount))
      : null;

  const lines = buildArOccurrenceLines({
    revenueAccount,
    subAccountTitle,
    vatStatus: transaction.vatStatus,
    totalAmount,
    explicitVat,
  });

  assertBalanced(lines);

  return { lines, counterAccountTitle: AR_OCCURRENCE_RECEIVABLE };
}

function buildArOccurrenceLines(params: {
  revenueAccount: string;
  subAccountTitle: string;
  vatStatus: VatStatus;
  totalAmount: number;
  explicitVat: number | null;
}): JournalLineDraft[] {
  const { revenueAccount, subAccountTitle, vatStatus, totalAmount, explicitVat } =
    params;

  if (vatStatus === VatStatus.DEDUCTIBLE) {
    let split;
    try {
      split = splitVatFromTotal(totalAmount, explicitVat);
    } catch {
      throw new JournalValidationError(
        JournalValidationCode.VAT_SUM_MISMATCH,
        '공급가액 + 부가세가 합계금액과 일치하지 않습니다.',
      );
    }

    if (split.vatAmount > 0) {
      return [
        {
          lineOrder: 1,
          accountTitle: AR_OCCURRENCE_RECEIVABLE,
          subAccountTitle: null,
          side: JournalLineSide.DEBIT,
          amount: split.totalAmount,
        },
        {
          lineOrder: 2,
          accountTitle: revenueAccount,
          subAccountTitle,
          side: JournalLineSide.CREDIT,
          amount: split.supplyAmount,
        },
        {
          lineOrder: 3,
          accountTitle: OUTPUT_VAT_ACCOUNT,
          subAccountTitle: null,
          side: JournalLineSide.CREDIT,
          amount: split.vatAmount,
        },
      ];
    }
  }

  return [
    {
      lineOrder: 1,
      accountTitle: AR_OCCURRENCE_RECEIVABLE,
      subAccountTitle: null,
      side: JournalLineSide.DEBIT,
      amount: totalAmount,
    },
    {
      lineOrder: 2,
      accountTitle: revenueAccount,
      subAccountTitle,
      side: JournalLineSide.CREDIT,
      amount: totalAmount,
    },
  ];
}

function buildLinesForVatStatus(params: {
  accountTitle: string;
  subAccountTitle: string;
  counterAccountTitle: string;
  vatStatus: VatStatus;
  totalAmount: number;
  explicitVat: number | null;
}): JournalLineDraft[] {
  const {
    accountTitle,
    subAccountTitle,
    counterAccountTitle,
    vatStatus,
    totalAmount,
    explicitVat,
  } = params;

  if (vatStatus === VatStatus.DEDUCTIBLE) {
    let split;
    try {
      split = splitVatFromTotal(totalAmount, explicitVat);
    } catch {
      throw new JournalValidationError(
        JournalValidationCode.VAT_SUM_MISMATCH,
        '공급가액 + 부가세가 합계금액과 일치하지 않습니다.',
      );
    }

    if (split.vatAmount > 0) {
      return [
        {
          lineOrder: 1,
          accountTitle,
          subAccountTitle,
          side: JournalLineSide.DEBIT,
          amount: split.supplyAmount,
        },
        {
          lineOrder: 2,
          accountTitle: INPUT_VAT_ACCOUNT,
          subAccountTitle: null,
          side: JournalLineSide.DEBIT,
          amount: split.vatAmount,
        },
        {
          lineOrder: 3,
          accountTitle: counterAccountTitle,
          subAccountTitle: null,
          side: JournalLineSide.CREDIT,
          amount: split.totalAmount,
        },
      ];
    }
  }

  return [
    {
      lineOrder: 1,
      accountTitle,
      subAccountTitle,
      side: JournalLineSide.DEBIT,
      amount: totalAmount,
    },
    {
      lineOrder: 2,
      accountTitle: counterAccountTitle,
      subAccountTitle: null,
      side: JournalLineSide.CREDIT,
      amount: totalAmount,
    },
  ];
}

export function assertBalanced(lines: JournalLineDraft[]): void {
  const debit = lines
    .filter((l) => l.side === JournalLineSide.DEBIT)
    .reduce((sum, l) => sum + l.amount, 0);
  const credit = lines
    .filter((l) => l.side === JournalLineSide.CREDIT)
    .reduce((sum, l) => sum + l.amount, 0);

  if (debit !== credit) {
    throw new JournalValidationError(
      JournalValidationCode.DEBIT_CREDIT_MISMATCH,
      `차변(${debit})과 대변(${credit}) 합계가 일치하지 않습니다.`,
    );
  }
}
