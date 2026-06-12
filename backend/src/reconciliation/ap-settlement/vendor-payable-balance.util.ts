import { JournalEntryStatus, JournalLineSide, Prisma } from '@prisma/client';
export function decimalToWholeWon(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === 'number') return Math.round(value);
  if (typeof value === 'object' && value !== null && 'toNumber' in value) {
    return Math.round((value as { toNumber: () => number }).toNumber());
  }
  return Math.round(Number(value));
}

const AP_PAYABLE_ACCOUNT = '미지급금';
const PAYROLL_PAYABLE_ACCOUNT = '미지급급여';
const WITHHOLDING_PAYABLE_ACCOUNT = '예수금';

export const VENDOR_SETTLEMENT_ACCOUNTS = [
  AP_PAYABLE_ACCOUNT,
  PAYROLL_PAYABLE_ACCOUNT,
  WITHHOLDING_PAYABLE_ACCOUNT,
] as const;

type PrismaTx = Prisma.TransactionClient;

type SubBucket = { credit: number; debit: number };

function accumulateBySub(
  lines: Array<{
    accountTitle: string;
    side: JournalLineSide;
    amount: unknown;
    subAccountTitle: string | null;
  }>,
): Map<string, SubBucket> {
  const bySub = new Map<string, SubBucket>();
  for (const line of lines) {
    const key = line.subAccountTitle?.trim() || '일반미지급';
    const bucket = bySub.get(key) ?? { credit: 0, debit: 0 };
    const amt = decimalToWholeWon(line.amount);
    if (line.side === JournalLineSide.CREDIT) bucket.credit += amt;
    else bucket.debit += amt;
    bySub.set(key, bucket);
  }
  return bySub;
}

function balanceForSub(bySub: Map<string, SubBucket>, sub: string): number {
  const bucket = bySub.get(sub) ?? { credit: 0, debit: 0 };
  return bucket.credit - bucket.debit;
}

/** 거래처별 미지급금·미지급급여·예수금 잔액 (통장 매칭용) */
export async function computeVendorSettlementBalances(
  client: PrismaTx,
  corporationId: string,
): Promise<{
  total: number;
  byVendor: Array<{
    vendorId: string;
    tradeName: string;
    businessNumber: string;
    subAccountTitle: string;
    balances: {
      미지급금: number;
      미지급급여: number;
      예수금: number;
    };
    balance: number;
    debitAccountTitle: string;
  }>;
}> {
  const accountLines = await Promise.all(
    VENDOR_SETTLEMENT_ACCOUNTS.map(async (accountTitle) => {
      const lines = await client.journalEntryLine.findMany({
        where: {
          accountTitle,
          journalEntry: {
            corporationId,
            status: JournalEntryStatus.CONFIRMED,
          },
        },
        select: { side: true, amount: true, subAccountTitle: true, accountTitle: true },
      });
      return { accountTitle, bySub: accumulateBySub(lines) };
    }),
  );

  const byAccountSub = new Map(
    accountLines.map((row) => [row.accountTitle, row.bySub]),
  );

  const vendors = await client.vendor.findMany({
    where: { corporationId, isActive: true },
    select: { id: true, tradeName: true, businessNumber: true },
    orderBy: { tradeName: 'asc' },
  });

  let total = 0;
  const byVendor: Array<{
    vendorId: string;
    tradeName: string;
    businessNumber: string;
    subAccountTitle: string;
    balances: { 미지급금: number; 미지급급여: number; 예수금: number };
    balance: number;
    debitAccountTitle: string;
  }> = [];

  for (const vendor of vendors) {
    const sub = vendor.tradeName.trim();
    const balances = {
      미지급금: balanceForSub(byAccountSub.get(AP_PAYABLE_ACCOUNT) ?? new Map(), sub),
      미지급급여: balanceForSub(
        byAccountSub.get(PAYROLL_PAYABLE_ACCOUNT) ?? new Map(),
        sub,
      ),
      예수금: balanceForSub(
        byAccountSub.get(WITHHOLDING_PAYABLE_ACCOUNT) ?? new Map(),
        sub,
      ),
    };
    const balance = balances.미지급금 + balances.미지급급여 + balances.예수금;
    if (balance === 0) continue;

    total += balance;
    byVendor.push({
      vendorId: vendor.id,
      tradeName: vendor.tradeName,
      businessNumber: vendor.businessNumber,
      subAccountTitle: sub,
      balances,
      balance,
      debitAccountTitle: pickDebitAccountTitle(balances),
    });
  }

  return { total, byVendor };
}

export function pickDebitAccountTitle(balances: {
  미지급금: number;
  미지급급여: number;
  예수금: number;
}): string {
  if (balances.미지급급여 > 0) return PAYROLL_PAYABLE_ACCOUNT;
  if (balances.예수금 > 0) return WITHHOLDING_PAYABLE_ACCOUNT;
  if (balances.미지급금 > 0) return AP_PAYABLE_ACCOUNT;
  return AP_PAYABLE_ACCOUNT;
}

/** @deprecated 미지급금만 — 신규 코드는 computeVendorSettlementBalances 사용 */
export async function computeApPayableBalances(
  client: PrismaTx,
  corporationId: string,
) {
  const { total, byVendor } = await computeVendorSettlementBalances(
    client,
    corporationId,
  );
  return {
    total: byVendor.reduce((s, v) => s + v.balances.미지급금, 0),
    byVendor: byVendor
      .filter((v) => v.balances.미지급금 !== 0)
      .map((v) => ({
        vendorId: v.vendorId,
        tradeName: v.tradeName,
        businessNumber: v.businessNumber,
        subAccountTitle: v.subAccountTitle,
        balance: v.balances.미지급금,
      })),
  };
}
