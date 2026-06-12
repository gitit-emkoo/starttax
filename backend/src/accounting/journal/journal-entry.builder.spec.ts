import {
  JournalLineSide,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import { splitVatFromTotal } from '../vat/vat-split.util';
import { buildJournalEntryPlan } from './journal-entry.builder';
import { JournalValidationCode } from './journal-validation.codes';

describe('splitVatFromTotal', () => {
  it('역산: ROUND(합계/1.1) + VAT = 합계', () => {
    expect(splitVatFromTotal(3300)).toEqual({
      totalAmount: 3300,
      supplyAmount: 3000,
      vatAmount: 300,
    });
  });

  it('3300원 편의점 예시 (2727 + 273)', () => {
    expect(splitVatFromTotal(3000)).toEqual({
      totalAmount: 3000,
      supplyAmount: 2727,
      vatAmount: 273,
    });
  });

  it('CSV vatAmount 우선 + 합계 검증', () => {
    expect(splitVatFromTotal(3300, 300)).toEqual({
      totalAmount: 3300,
      supplyAmount: 3000,
      vatAmount: 300,
    });
  });

  it('CSV vatAmount가 합계를 초과하면 거부', () => {
    expect(() => splitVatFromTotal(3300, 3301)).toThrow('VAT_SUM_MISMATCH');
  });
});

describe('buildJournalEntryPlan', () => {
  const baseTx = {
    id: 'tx1',
    corporationId: 'c1',
    transactionDate: new Date('2026-05-01'),
    merchantName: '편의점',
    amount: 3000,
    vatAmount: null,
    sourceType: TransactionSourceType.CARD_CSV,
    accountTitle: '복리후생비',
    subAccountTitle: '기타복리후생',
    vatStatus: VatStatus.DEDUCTIBLE,
  };

  it('DEDUCTIBLE 카드 3줄: 비용+부가세대급금 / 카드미지급금', () => {
    const plan = buildJournalEntryPlan(baseTx as never);
    expect(plan.lines).toHaveLength(3);
    expect(plan.lines[0]).toMatchObject({
      accountTitle: '복리후생비',
      subAccountTitle: '기타복리후생',
      side: JournalLineSide.DEBIT,
      amount: 2727,
    });
    expect(plan.lines[1]).toMatchObject({
      accountTitle: '부가세대급금',
      subAccountTitle: null,
      side: JournalLineSide.DEBIT,
      amount: 273,
    });
    expect(plan.lines[2]).toMatchObject({
      accountTitle: '카드미지급금',
      subAccountTitle: null,
      side: JournalLineSide.CREDIT,
      amount: 3000,
    });
  });

  it('NON_DEDUCTIBLE 2줄 전액 비용', () => {
    const plan = buildJournalEntryPlan({
      ...baseTx,
      vatStatus: VatStatus.NON_DEDUCTIBLE,
    } as never);
    expect(plan.lines).toHaveLength(2);
    expect(plan.lines[0].amount).toBe(3000);
    expect(plan.lines[1].amount).toBe(3000);
  });

  it('EXEMPT 2줄, 부가세대급금 없음', () => {
    const plan = buildJournalEntryPlan({
      ...baseTx,
      vatStatus: VatStatus.EXEMPT,
    } as never);
    expect(plan.lines).toHaveLength(2);
    expect(plan.lines.some((l) => l.accountTitle === '부가세대급금')).toBe(false);
  });

  it('subAccountTitle 없으면 SUB_ACCOUNT_MISSING', () => {
    expect(() =>
      buildJournalEntryPlan({ ...baseTx, subAccountTitle: null } as never),
    ).toThrow(expect.objectContaining({ code: JournalValidationCode.SUB_ACCOUNT_MISSING }));
  });
});
