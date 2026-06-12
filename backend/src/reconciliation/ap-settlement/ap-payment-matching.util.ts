import { looksLikeBusinessNumberDisplay } from '../ap-occurrence/business-number.util';



export function normalizeMerchantKey(raw: string): string {

  return raw

    .toLowerCase()

    .replace(/\u00a0/g, ' ')

    .replace(/\s+/g, '')

    .replace(/[^0-9a-z가-힣]/g, '')

    .trim();

}



export function merchantMatchesVendor(

  bankMerchant: string,

  tradeName: string,

  aliases: string[],

): boolean {

  const bank = normalizeMerchantKey(bankMerchant);

  if (!bank || looksLikeBusinessNumberDisplay(bankMerchant)) {

    return false;

  }



  const names = [tradeName, ...aliases]

    .map((n) => normalizeMerchantKey(n))

    .filter((n) => n.length >= 2);



  for (const name of names) {

    if (bank.includes(name) || name.includes(bank)) {

      return true;

    }

  }

  return false;

}



export function toMonthKey(date: Date): number {

  return date.getFullYear() * 100 + (date.getMonth() + 1);

}



export type ApVendorMatchCandidate = {

  vendorId: string;

  tradeName: string;

  aliases: string[];

  balance: number;

  /** AP 발생 거래의 귀속월 (yyyyMM) */

  occurrenceMonthKeys: number[];

};



export type ApBankPaymentMatchInput = {

  bankText: string;

  amount: number;

  paymentDate: Date;

};



export type BankWithdrawalRow = {

  rowId: string;

  bankText: string;

  amount: number;

  paymentDate: Date;

};



export type WithdrawalSettlementAssignment = {

  rowId: string;

  vendorId: string;

  kind: 'AP_PAYMENT' | 'PREPAID';

};



/** 통장 적요·기재내용으로 매칭되는 Vendor (0명 또는 2명 이상이면 null) */

export function resolveVendorByBankText(

  bankText: string,

  vendors: ApVendorMatchCandidate[],

): ApVendorMatchCandidate | null {

  const named = vendors.filter((v) =>

    merchantMatchesVendor(bankText, v.tradeName, v.aliases),

  );

  if (named.length === 1) return named[0]!;

  return null;

}



/**

 * 1차 이름 매칭 후 2차 금액:

 * - 이름 맞고 배치에 AP 없고 금액≤잔액 → AP_PAYMENT

 * - 이름 맞고 이미 AP 있음 / 금액 초과·불일치 → PREPAID

 */

export function resolveNamedVendorSettlementKind(

  bank: ApBankPaymentMatchInput,

  vendor: ApVendorMatchCandidate,

  batchAlreadyHasApForVendor: boolean,

): 'AP_PAYMENT' | 'PREPAID' | null {

  if (!merchantMatchesVendor(bank.bankText, vendor.tradeName, vendor.aliases)) {

    return null;

  }



  if (batchAlreadyHasApForVendor) {

    return 'PREPAID';

  }



  if (bank.amount > 0 && bank.amount <= vendor.balance) {

    return 'AP_PAYMENT';

  }



  return 'PREPAID';

}



/**

 * 이름으로 어느 Vendor와도 매칭되지 않을 때만 — 미지급 잔액=출금액인 Vendor가 정확히 1명.

 */

export function pickAmountOnlyUnnamedApMatch(

  bank: ApBankPaymentMatchInput,

  vendors: ApVendorMatchCandidate[],

): ApVendorMatchCandidate | null {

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



/**

 * @deprecated Use resolveNamedVendorSettlementKind + pickAmountOnlyUnnamedApMatch

 */

export function scoreApPaymentVendorMatch(

  bank: ApBankPaymentMatchInput,

  vendor: ApVendorMatchCandidate,

): number | null {

  if (!merchantMatchesVendor(bank.bankText, vendor.tradeName, vendor.aliases)) {

    return null;

  }

  if (vendor.balance <= 0 || bank.amount <= 0 || bank.amount > vendor.balance) {

    return null;

  }



  let score = 0;

  const paymentMonthKey = toMonthKey(bank.paymentDate);



  if (bank.amount === vendor.balance) {

    score += 100;

  } else {

    score += 50;

  }



  if (vendor.occurrenceMonthKeys.includes(paymentMonthKey)) {

    score += 40;

  } else if (

    vendor.occurrenceMonthKeys.some((m) => Math.abs(m - paymentMonthKey) <= 2)

  ) {

    score += 15;

  }



  score += 50;

  return score;

}



/** 이름 우선 AP; 이름 없을 때만 금액 단독(잔액=출금, Vendor 1명) */

export function pickApPaymentVendorMatch(

  bank: ApBankPaymentMatchInput,

  vendors: ApVendorMatchCandidate[],

): ApVendorMatchCandidate | null {

  const named = vendors.filter(

    (v) =>

      v.balance > 0 &&

      bank.amount > 0 &&

      merchantMatchesVendor(bank.bankText, v.tradeName, v.aliases),

  );



  if (named.length === 1) {

    const v = named[0]!;

    if (bank.amount <= v.balance) return v;

    return null;

  }



  if (named.length > 1) {

    const exact = named.filter(

      (v) => v.balance === bank.amount && bank.amount <= v.balance,

    );

    if (exact.length === 1) return exact[0]!;

    return null;

  }



  return pickAmountOnlyUnnamedApMatch(bank, vendors);

}



/**

 * 같은 Vendor·같은 통장 업로드 배치:

 * 1) 미지급 잔액 이내(전액 일치 우선) → AP_PAYMENT

 * 2) 잔액 소진 후 나머지 상호·대표 일치 출금 → PREPAID

 */

export function assignVendorWithdrawalKinds(

  withdrawals: BankWithdrawalRow[],

  vendor: ApVendorMatchCandidate,

  initialApBalance: number,

): WithdrawalSettlementAssignment[] {

  const matched = withdrawals.filter((w) =>

    merchantMatchesVendor(w.bankText, vendor.tradeName, vendor.aliases),

  );

  if (matched.length === 0) return [];



  const assignments: WithdrawalSettlementAssignment[] = [];

  let remainingBalance = initialApBalance;



  const sortedForAp = [...matched].sort((a, b) => {

    const aExact = a.amount === initialApBalance ? 1 : 0;

    const bExact = b.amount === initialApBalance ? 1 : 0;

    if (bExact !== aExact) return bExact - aExact;

    const aFits = a.amount <= initialApBalance ? 1 : 0;

    const bFits = b.amount <= initialApBalance ? 1 : 0;

    if (bFits !== aFits) return bFits - aFits;

    return a.paymentDate.getTime() - b.paymentDate.getTime();

  });



  const apAssigned = new Set<string>();

  for (const w of sortedForAp) {

    if (remainingBalance > 0 && w.amount > 0 && w.amount <= remainingBalance) {

      assignments.push({

        rowId: w.rowId,

        vendorId: vendor.vendorId,

        kind: 'AP_PAYMENT',

      });

      remainingBalance -= w.amount;

      apAssigned.add(w.rowId);

    }

  }



  for (const w of matched) {

    if (apAssigned.has(w.rowId)) continue;

    assignments.push({

      rowId: w.rowId,

      vendorId: vendor.vendorId,

      kind: 'PREPAID',

    });

  }



  return assignments;

}



/**

 * 같은 통장 업로드에서 AP로 잡힌 출금과 적요·기재내용 키가 같으면

 * 나머지 미배정 출금 → PREPAID (이름 매칭 보완).

 */

export function assignSameBankTextSiblingPrepaid(

  withdrawals: BankWithdrawalRow[],

  assignments: WithdrawalSettlementAssignment[],

): WithdrawalSettlementAssignment[] {

  const result = [...assignments];

  const assignedRowIds = new Set(result.map((a) => a.rowId));



  for (const ap of result.filter((a) => a.kind === 'AP_PAYMENT')) {

    const apWithdrawal = withdrawals.find((w) => w.rowId === ap.rowId);

    if (!apWithdrawal) continue;



    const apKey = normalizeMerchantKey(apWithdrawal.bankText);

    if (!apKey) continue;



    for (const w of withdrawals) {

      if (assignedRowIds.has(w.rowId)) continue;

      const wKey = normalizeMerchantKey(w.bankText);

      if (!wKey || wKey !== apKey) continue;



      result.push({

        rowId: w.rowId,

        vendorId: ap.vendorId,

        kind: 'PREPAID',

      });

      assignedRowIds.add(w.rowId);

    }

  }



  return result;

}



export function buildApPaymentUserMessage(params: {

  tradeName: string;

  amount: number;

  paymentMonthLabel?: string;

}): string {

  const month = params.paymentMonthLabel

    ? ` ${params.paymentMonthLabel}`

    : '';

  return `이 출금은 ${params.tradeName}${month} 지급으로 보여요. 맞나요?`;

}



export function buildPrepaidUserMessage(params: {

  tradeName: string;

  amount: number;

}): string {

  return `이 출금은 ${params.tradeName} 선지급으로 보여요. 맞나요?`;

}


