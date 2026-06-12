import { accountKey } from './display-label.utils';
import {
  ChartAccountEntry,
  DEFENSE_ACCOUNT_TITLE,
  DEFENSE_SUB_ACCOUNT_TITLE,
  MISC_EXPENSE_ACCOUNT_TITLE,
  MISC_EXPENSE_SUB_ACCOUNT_TITLE,
} from './chart-of-accounts.types';

const ENTRIES: ChartAccountEntry[] = [
  { accountTitle: '복리후생비', subAccountTitle: '식대', displayLabel: '직원 식대', closingEligible: true },
  { accountTitle: '복리후생비', subAccountTitle: '간식대', displayLabel: '직원 간식/커피', closingEligible: true },
  { accountTitle: '복리후생비', subAccountTitle: '야근식대', displayLabel: '야근 식대', closingEligible: true },
  { accountTitle: '복리후생비', subAccountTitle: '기타복리후생', displayLabel: '탕비/간식', closingEligible: true },
  { accountTitle: '복리후생비', subAccountTitle: '회식대', displayLabel: '직원 회식', closingEligible: true },
  { accountTitle: '지급수수료', subAccountTitle: '서버비', displayLabel: '서버비', closingEligible: true },
  { accountTitle: '지급수수료', subAccountTitle: 'SaaS', displayLabel: 'SaaS', closingEligible: true },
  { accountTitle: '지급수수료', subAccountTitle: '보증수수료', displayLabel: '보증 수수료', closingEligible: true },
  { accountTitle: '광고선전비', subAccountTitle: 'SNS광고', displayLabel: 'SNS 광고', closingEligible: true },
  { accountTitle: '광고선전비', subAccountTitle: '검색광고', displayLabel: '검색 광고', closingEligible: true },
  { accountTitle: '통신비', subAccountTitle: '사무실인터넷', displayLabel: '인터넷/통신', closingEligible: true },
  { accountTitle: '여비교통비', subAccountTitle: '출장교통', displayLabel: '출장·교통', closingEligible: true },
  { accountTitle: '여비교통비', subAccountTitle: '주차비', displayLabel: '주차비', closingEligible: true },
  { accountTitle: '여비교통비', subAccountTitle: '하이패스', displayLabel: '하이패스', closingEligible: true },
  { accountTitle: '사무용품비', subAccountTitle: '사무용품', displayLabel: '사무용품', closingEligible: true },
  { accountTitle: '소모품비', subAccountTitle: '사무소모품', displayLabel: '사무소모품', closingEligible: true },
  { accountTitle: '외주용역비', subAccountTitle: '개발외주', displayLabel: '개발 외주', closingEligible: true },
  { accountTitle: '지급임차료', subAccountTitle: '공유오피스', displayLabel: '공유오피스', closingEligible: true },
  { accountTitle: '접대비', subAccountTitle: '식사접대', displayLabel: '거래처 접대', closingEligible: true },
  { accountTitle: '이자비용', subAccountTitle: '정책자금 이자', displayLabel: '정책자금 이자', closingEligible: true },
  { accountTitle: '이자비용', subAccountTitle: '은행대출 이자', displayLabel: '대출 이자', closingEligible: true },
  {
    accountTitle: DEFENSE_ACCOUNT_TITLE,
    subAccountTitle: DEFENSE_SUB_ACCOUNT_TITLE,
    displayLabel: '확인 필요 거래',
    closingEligible: false,
  },
  {
    accountTitle: MISC_EXPENSE_ACCOUNT_TITLE,
    subAccountTitle: MISC_EXPENSE_SUB_ACCOUNT_TITLE,
    displayLabel: '기타 소액 비용',
    closingEligible: true,
  },
];

export const CHART_OF_ACCOUNTS_REGISTRY = new Map<string, ChartAccountEntry>(
  ENTRIES.map((e) => [accountKey(e.accountTitle, e.subAccountTitle), e]),
);

export function getChartEntry(
  accountTitle: string,
  subAccountTitle: string,
): ChartAccountEntry | undefined {
  return CHART_OF_ACCOUNTS_REGISTRY.get(accountKey(accountTitle, subAccountTitle));
}

export function getDisplayLabel(accountTitle: string, subAccountTitle?: string | null): string {
  if (subAccountTitle) {
    const hit = getChartEntry(accountTitle, subAccountTitle);
    if (hit) return hit.displayLabel;
    return subAccountTitle;
  }
  return accountTitle;
}
