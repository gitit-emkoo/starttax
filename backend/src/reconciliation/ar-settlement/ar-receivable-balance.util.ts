import { JournalEntryStatus, JournalLineSide, Prisma } from '@prisma/client';

const AR_RECEIVABLE_ACCOUNT = '매출채권';

type PrismaTx = Prisma.TransactionClient;

export function decimalToWholeWon(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === 'number') return Math.round(value);
  if (typeof value === 'object' && value !== null && 'toNumber' in value) {
    return Math.round((value as { toNumber: () => number }).toNumber());
  }
  return Math.round(Number(value));
}

/** 매출채권 보조(상호)별 잔액 = 발생 차변 − 회수 대변 */
export async function computeArReceivableBalances(
  client: PrismaTx,
  corporationId: string,
): Promise<{
  total: number;
  byVendor: Array<{
    vendorId: string;
    tradeName: string;
    businessNumber: string;
    subAccountTitle: string;
    balance: number;
  }>;
}> {
  const lines = await client.journalEntryLine.findMany({
    where: {
      accountTitle: AR_RECEIVABLE_ACCOUNT,
      journalEntry: {
        corporationId,
        status: JournalEntryStatus.CONFIRMED,
      },
    },
    select: { side: true, amount: true, subAccountTitle: true },
  });

  const bySub = new Map<string, { debit: number; credit: number }>();
  for (const line of lines) {
    const key = line.subAccountTitle?.trim() || '일반매출채권';
    const bucket = bySub.get(key) ?? { debit: 0, credit: 0 };
    const amt = decimalToWholeWon(line.amount);
    if (line.side === JournalLineSide.DEBIT) bucket.debit += amt;
    else bucket.credit += amt;
    bySub.set(key, bucket);
  }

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
    balance: number;
  }> = [];

  for (const vendor of vendors) {
    const sub = vendor.tradeName.trim();
    const bucket = bySub.get(sub) ?? { debit: 0, credit: 0 };
    const balance = bucket.debit - bucket.credit;
    if (balance === 0 && bucket.debit === 0 && bucket.credit === 0) {
      continue;
    }
    total += balance;
    byVendor.push({
      vendorId: vendor.id,
      tradeName: vendor.tradeName,
      businessNumber: vendor.businessNumber,
      subAccountTitle: sub,
      balance,
    });
  }

  return { total, byVendor };
}
