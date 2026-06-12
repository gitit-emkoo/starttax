import {
  merchantMatchesVendor,
  normalizeMerchantKey,
  toMonthKey,
  type ApBankPaymentMatchInput,
  type ApVendorMatchCandidate,
} from '../ap-settlement/ap-payment-matching.util';

export type ArVendorMatchCandidate = ApVendorMatchCandidate;
export type ArBankDepositMatchInput = ApBankPaymentMatchInput;

export type BankDepositRow = {
  rowId: string;
  bankText: string;
  amount: number;
  paymentDate: Date;
};

export type DepositSettlementAssignment = {
  rowId: string;
  vendorId: string;
  kind: 'AR_COLLECTION' | 'ADVANCE_RECEIVED';
};

export { merchantMatchesVendor, normalizeMerchantKey, toMonthKey };

export function resolveVendorByBankText(
  bankText: string,
  vendors: ArVendorMatchCandidate[],
): ArVendorMatchCandidate | null {
  const named = vendors.filter((v) =>
    merchantMatchesVendor(bankText, v.tradeName, v.aliases),
  );
  if (named.length === 1) return named[0]!;
  return null;
}

export function resolveNamedVendorCollectionKind(
  bank: ArBankDepositMatchInput,
  vendor: ArVendorMatchCandidate,
  batchAlreadyHasCollectionForVendor: boolean,
): 'AR_COLLECTION' | 'ADVANCE_RECEIVED' | null {
  if (!merchantMatchesVendor(bank.bankText, vendor.tradeName, vendor.aliases)) {
    return null;
  }
  if (batchAlreadyHasCollectionForVendor) {
    return 'ADVANCE_RECEIVED';
  }
  if (bank.amount > 0 && bank.amount <= vendor.balance) {
    return 'AR_COLLECTION';
  }
  return 'ADVANCE_RECEIVED';
}

export function pickAmountOnlyUnnamedArMatch(
  bank: ArBankDepositMatchInput,
  vendors: ArVendorMatchCandidate[],
): ArVendorMatchCandidate | null {
  if (
    vendors.some((v) =>
      merchantMatchesVendor(bank.bankText, v.tradeName, v.aliases),
    )
  ) {
    return null;
  }
  const candidates = vendors.filter(
    (v) =>
      v.balance > 0 &&
      bank.amount > 0 &&
      bank.amount === v.balance &&
      bank.amount <= v.balance,
  );
  if (candidates.length === 1) return candidates[0]!;
  return null;
}

export function assignVendorDepositKinds(
  deposits: BankDepositRow[],
  vendor: ArVendorMatchCandidate,
  initialArBalance: number,
): DepositSettlementAssignment[] {
  const matched = deposits.filter((d) =>
    merchantMatchesVendor(d.bankText, vendor.tradeName, vendor.aliases),
  );
  if (matched.length === 0) return [];

  const assignments: DepositSettlementAssignment[] = [];
  let remainingBalance = initialArBalance;

  const sortedForCollection = [...matched].sort((a, b) => {
    const aExact = a.amount === initialArBalance ? 1 : 0;
    const bExact = b.amount === initialArBalance ? 1 : 0;
    if (bExact !== aExact) return bExact - aExact;
    const aFits = a.amount <= initialArBalance ? 1 : 0;
    const bFits = b.amount <= initialArBalance ? 1 : 0;
    if (bFits !== aFits) return bFits - aFits;
    return a.paymentDate.getTime() - b.paymentDate.getTime();
  });

  const collectionAssigned = new Set<string>();
  for (const d of sortedForCollection) {
    if (remainingBalance > 0 && d.amount > 0 && d.amount <= remainingBalance) {
      assignments.push({
        rowId: d.rowId,
        vendorId: vendor.vendorId,
        kind: 'AR_COLLECTION',
      });
      remainingBalance -= d.amount;
      collectionAssigned.add(d.rowId);
    }
  }

  for (const d of matched) {
    if (collectionAssigned.has(d.rowId)) continue;
    assignments.push({
      rowId: d.rowId,
      vendorId: vendor.vendorId,
      kind: 'ADVANCE_RECEIVED',
    });
  }

  return assignments;
}

export function assignSameBankTextSiblingAdvance(
  deposits: BankDepositRow[],
  assignments: DepositSettlementAssignment[],
): DepositSettlementAssignment[] {
  const result = [...assignments];
  const assignedRowIds = new Set(result.map((a) => a.rowId));

  for (const col of result.filter((a) => a.kind === 'AR_COLLECTION')) {
    const colDeposit = deposits.find((d) => d.rowId === col.rowId);
    if (!colDeposit) continue;

    const key = normalizeMerchantKey(colDeposit.bankText);
    if (!key) continue;

    for (const d of deposits) {
      if (assignedRowIds.has(d.rowId)) continue;
      const dKey = normalizeMerchantKey(d.bankText);
      if (!dKey || dKey !== key) continue;

      result.push({
        rowId: d.rowId,
        vendorId: col.vendorId,
        kind: 'ADVANCE_RECEIVED',
      });
      assignedRowIds.add(d.rowId);
    }
  }

  return result;
}

export function buildArCollectionUserMessage(params: {
  tradeName: string;
  amount: number;
}): string {
  return `이 입금은 ${params.tradeName} 매출대금 수금으로 보여요. 맞나요?`;
}

export function buildAdvanceReceivedUserMessage(params: {
  tradeName: string;
  amount: number;
}): string {
  return `이 입금은 ${params.tradeName} 선수금으로 보여요. 맞나요?`;
}
