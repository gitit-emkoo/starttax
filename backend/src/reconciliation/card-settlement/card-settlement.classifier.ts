import { TransactionSourceType } from '@prisma/client';
import {
  CARD_SETTLEMENT_BLACKLIST,
  CARD_SETTLEMENT_MIN_AMOUNT_WON,
  CARD_SETTLEMENT_WHITELIST,
} from './card-settlement-keywords';

export interface CardSettlementClassifyInput {
  sourceType: TransactionSourceType;
  merchantName: string;
  amount: number;
}

export interface CardSettlementClassifyResult {
  isCandidate: boolean;
  matchedKeyword?: string;
  settlementAmount: number;
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

function toWholeWon(amount: number): number {
  return Math.round(Math.abs(amount));
}

export function classifyCardSettlementCandidate(
  input: CardSettlementClassifyInput,
): CardSettlementClassifyResult {
  if (input.sourceType !== TransactionSourceType.BANK_CSV) {
    return { isCandidate: false, settlementAmount: 0 };
  }

  const settlementAmount = toWholeWon(input.amount);
  if (settlementAmount < CARD_SETTLEMENT_MIN_AMOUNT_WON) {
    return { isCandidate: false, settlementAmount };
  }

  const text = normalizeText(input.merchantName ?? '');
  if (!text) {
    return { isCandidate: false, settlementAmount };
  }

  for (const blocked of CARD_SETTLEMENT_BLACKLIST) {
    if (text.includes(normalizeText(blocked))) {
      return { isCandidate: false, settlementAmount };
    }
  }

  for (const keyword of CARD_SETTLEMENT_WHITELIST) {
    if (text.includes(normalizeText(keyword))) {
      return { isCandidate: true, matchedKeyword: keyword, settlementAmount };
    }
  }

  return { isCandidate: false, settlementAmount };
}
