import {
  CorporationCardType,
  TransactionProcessingKind,
  TransactionSourceType,
} from '@prisma/client';
import { classifyCardSettlementCandidate } from './card-settlement.classifier';

export type BankTransactionDirection = 'WITHDRAW' | 'DEPOSIT' | 'UNKNOWN';

export type BankCardUploadAction =
  | { kind: 'KEEP_EXPENSE_OCCURRENCE' }
  | { kind: 'BANK_DUPLICATE_IGNORED' }
  | {
      kind: 'BANK_SETTLEMENT_CANDIDATE';
      /** 등록 카드 1장 확정 시 항상 채움 */
      matchedCardId: string;
      issuerKey: string;
      settlementAmount: number;
    };

export interface RegisteredPaymentCard {
  id: string;
  cardType: CorporationCardType;
  issuerKey: string;
  issuerName?: string | null;
  cardNumberLast4?: string;
  linkedBankAccountId: string | null;
  isActive: boolean;
}

/** 통장 CSV 적요·기재내용·거래내용 — Vendor/AP·카드 매칭용 (merchantName과 별도 보강) */
const BANK_CHANNEL_PAYLOAD_KEYS = ['적요', '기재내용', '거래구분', '거래내용'];

export interface ResolveBankCardUploadInput {
  sourceType: TransactionSourceType;
  direction: BankTransactionDirection;
  merchantName: string;
  amount: number;
  uploadBankAccountId: string | null;
  registeredCards: RegisteredPaymentCard[];
  rawPayload?: unknown;
}

export function normalizeIssuerKey(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

export function getBankTransactionDirection(
  rawPayload: unknown,
): BankTransactionDirection {
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    return 'UNKNOWN';
  }
  const direction = (rawPayload as Record<string, unknown>).__direction;
  if (direction === 'WITHDRAW') return 'WITHDRAW';
  if (direction === 'DEPOSIT') return 'DEPOSIT';
  return 'UNKNOWN';
}

const ISSUER_SUFFIX_RE = /(?:신용|체크|credit|check|card|카드)$/i;

/** 통장 적요 매칭용 — issuerKey·issuerName에서 후보 토큰 생성 */
export function expandIssuerMatchKeys(
  ...values: (string | null | undefined)[]
): string[] {
  const keys = new Set<string>();
  for (const raw of values) {
    if (!raw?.trim()) continue;
    const normalized = normalizeIssuerKey(raw);
    if (!normalized) continue;
    keys.add(normalized);

    const stripped = normalized.replace(ISSUER_SUFFIX_RE, '').trim();
    if (stripped.length >= 2) {
      keys.add(stripped);
    }
    if (normalized.endsWith('신용') && normalized.length > 2) {
      const brand = normalized.slice(0, -2);
      keys.add(brand);
      keys.add(`${brand}카드`);
    }
    if (normalized.endsWith('체크') && normalized.length > 2) {
      keys.add(normalized.slice(0, -2));
    }
  }

  if (keys.has('농협')) keys.add('nh');
  if (keys.has('nh')) keys.add('농협');

  return [...keys];
}

/** 카드사 매칭 — 기재내용(가맹점) + 거래내용/적요(채널) 결합 */
export function resolveBankIssuerMatchText(
  merchantName: string,
  rawPayload?: unknown,
): string {
  const parts: string[] = [];
  const seen = new Set<string>();

  const push = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    parts.push(trimmed);
  };

  push(merchantName ?? '');

  if (
    rawPayload &&
    typeof rawPayload === 'object' &&
    !Array.isArray(rawPayload)
  ) {
    const record = rawPayload as Record<string, unknown>;
    for (const key of BANK_CHANNEL_PAYLOAD_KEYS) {
      push(String(record[key] ?? ''));
    }
  }

  return parts.join(' ');
}

/** 통장 문구에서 카드번호 끝4자리 후보 추출 */
export function extractBankCardLast4Hints(text: string): string[] {
  const hints = new Set<string>();
  const source = text ?? '';

  for (const match of source.matchAll(/(?:\*|＊|[xX#])(\d{4})/g)) {
    hints.add(match[1]!);
  }
  for (const match of source.matchAll(/(?<!\d)(\d{4})(?!\d)/g)) {
    hints.add(match[1]!);
  }

  return [...hints];
}

export function matchesCardIssuer(
  merchantName: string,
  issuerKey: string,
): boolean {
  const merchant = normalizeIssuerKey(merchantName ?? '');
  if (!merchant) return false;
  return expandIssuerMatchKeys(issuerKey).some(
    (key) => key.length >= 2 && merchant.includes(key),
  );
}

export function matchesRegisteredCardIssuer(
  merchantName: string,
  card: Pick<RegisteredPaymentCard, 'issuerKey' | 'issuerName'>,
): boolean {
  const merchant = normalizeIssuerKey(merchantName ?? '');
  if (!merchant) return false;
  return expandIssuerMatchKeys(card.issuerKey, card.issuerName).some(
    (key) => key.length >= 2 && merchant.includes(key),
  );
}

export function disambiguateCreditMatchesByLast4<T extends { cardNumberLast4?: string }>(
  creditMatches: T[],
  issuerMatchText: string,
): T[] {
  if (creditMatches.length <= 1) {
    return creditMatches;
  }

  const hints = extractBankCardLast4Hints(issuerMatchText);
  if (hints.length === 0) {
    return creditMatches;
  }

  const narrowed = creditMatches.filter(
    (card) => card.cardNumberLast4 && hints.includes(card.cardNumberLast4),
  );
  return narrowed.length > 0 ? narrowed : creditMatches;
}

function findLinkedCheckIssuerMatch(
  input: ResolveBankCardUploadInput,
): boolean {
  if (!input.uploadBankAccountId) {
    return false;
  }

  const issuerMatchText = resolveBankIssuerMatchText(
    input.merchantName,
    input.rawPayload,
  );

  return input.registeredCards.some(
    (card) =>
      card.isActive &&
      card.cardType === CorporationCardType.CHECK &&
      card.linkedBankAccountId === input.uploadBankAccountId &&
      matchesRegisteredCardIssuer(issuerMatchText, card),
  );
}

/** 연결 통장 + CREDIT + 통장 문구에 등록 카드사명 일치 */
function findLinkedCreditIssuerMatches(
  input: ResolveBankCardUploadInput,
): RegisteredPaymentCard[] {
  if (!input.uploadBankAccountId) {
    return [];
  }

  const issuerMatchText = resolveBankIssuerMatchText(
    input.merchantName,
    input.rawPayload,
  );

  const issuerMatched = input.registeredCards.filter(
    (card) =>
      card.isActive &&
      card.cardType === CorporationCardType.CREDIT &&
      card.linkedBankAccountId === input.uploadBankAccountId &&
      matchesRegisteredCardIssuer(issuerMatchText, card),
  );

  return disambiguateCreditMatchesByLast4(issuerMatched, issuerMatchText);
}

/**
 * BANK 업로드 행의 카드 분기 — 연결 통장 + 등록 CREDIT + 기재 카드사명(±끝4자리) 1장 확정 시만 SETTLEMENT.
 * 통장 1행 = PaymentEvent 1건. 합산 출금(1건에 다카드)은 지원하지 않는다.
 */
export function resolveBankCardUploadAction(
  input: ResolveBankCardUploadInput,
): BankCardUploadAction {
  if (input.sourceType !== TransactionSourceType.BANK_CSV) {
    return { kind: 'KEEP_EXPENSE_OCCURRENCE' };
  }

  if (input.direction !== 'WITHDRAW') {
    return { kind: 'BANK_DUPLICATE_IGNORED' };
  }

  const issuerMatchText = resolveBankIssuerMatchText(
    input.merchantName,
    input.rawPayload,
  );
  const settlement = classifyCardSettlementCandidate({
    sourceType: TransactionSourceType.BANK_CSV,
    merchantName: issuerMatchText,
    amount: input.amount,
  });

  if (findLinkedCheckIssuerMatch(input)) {
    return { kind: 'BANK_DUPLICATE_IGNORED' };
  }

  const creditMatches = findLinkedCreditIssuerMatches(input);

  if (creditMatches.length !== 1 || !settlement.isCandidate) {
    return { kind: 'KEEP_EXPENSE_OCCURRENCE' };
  }

  const card = creditMatches[0]!;
  return {
    kind: 'BANK_SETTLEMENT_CANDIDATE',
    matchedCardId: card.id,
    issuerKey: card.issuerKey,
    settlementAmount: settlement.settlementAmount,
  };
}

export function processingKindForAction(
  action: BankCardUploadAction,
): TransactionProcessingKind {
  switch (action.kind) {
    case 'BANK_DUPLICATE_IGNORED':
      return TransactionProcessingKind.BANK_DUPLICATE_IGNORED;
    case 'BANK_SETTLEMENT_CANDIDATE':
      return TransactionProcessingKind.BANK_SETTLEMENT_CANDIDATE;
    default:
      return TransactionProcessingKind.EXPENSE_OCCURRENCE;
  }
}
