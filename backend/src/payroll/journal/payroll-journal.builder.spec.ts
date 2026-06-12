import { JournalLineSide } from '@prisma/client';
import {
  buildInsuranceOccurrenceJournal,
  buildSalaryOccurrenceJournal,
  buildTaxOccurrenceJournal,
} from './payroll-journal.builder';

const vendors = {
  employees: { emp1: '홍길동' },
  nps: '국민연금공단',
  nhis: '국민건강보험공단',
  comwel: '근로복지공단',
  nts: '국세청',
  localTax: '서울특별시 강남구',
};

const snapshot = {
  employeeId: 'emp1',
  employeeName: '홍길동',
  grossSalary: 3_000_000,
  netPay: 2_795_000,
  withholdingTax: 50_000,
  localTax: 5_000,
  nationalPensionEmployee: 100_000,
  nationalPensionEmployer: 100_000,
  healthInsuranceEmployee: 40_000,
  healthInsuranceEmployer: 40_000,
  longTermCareEmployee: 5_000,
  longTermCareEmployer: 5_000,
  employmentInsuranceEmployee: 5_000,
  employmentInsuranceEmployer: 10_000,
  workersCompEmployer: 5_000,
};

describe('payroll occurrence journals (3 sheets)', () => {
  it('급여 전표 — 직원별 급여 차변·미지급급여 대변', () => {
    const lines = buildSalaryOccurrenceJournal([snapshot], vendors);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({
      accountTitle: '급여',
      subAccountTitle: '홍길동',
      side: JournalLineSide.DEBIT,
      amount: 3_000_000,
    });
    expect(lines[1]).toMatchObject({
      accountTitle: '미지급급여',
      subAccountTitle: '홍길동',
      side: JournalLineSide.CREDIT,
      amount: 2_795_000,
    });
  });

  it('4대보험 전표 — 기관별 근로자·회사부담 예수금 라인', () => {
    const lines = buildInsuranceOccurrenceJournal([snapshot], vendors);
    const credits = lines.filter((l) => l.side === JournalLineSide.CREDIT);
    expect(credits.length).toBeGreaterThanOrEqual(3);
    expect(lines.some((l) => l.subAccountTitle === '국민연금공단')).toBe(true);
  });

  it('세금 전표 — 국세청·지방세 예수금', () => {
    const lines = buildTaxOccurrenceJournal([snapshot], vendors);
    expect(lines).toHaveLength(2);
    expect(lines[0].amount).toBe(50_000);
    expect(lines[1].amount).toBe(5_000);
  });

  it('3장 합계 차대 균형', () => {
    const salary = buildSalaryOccurrenceJournal([snapshot], vendors);
    const insurance = buildInsuranceOccurrenceJournal([snapshot], vendors);
    const tax = buildTaxOccurrenceJournal([snapshot], vendors);
    const all = [...salary, ...insurance, ...tax];
    const debit = all
      .filter((l) => l.side === JournalLineSide.DEBIT)
      .reduce((s, l) => s + l.amount, 0);
    const credit = all
      .filter((l) => l.side === JournalLineSide.CREDIT)
      .reduce((s, l) => s + l.amount, 0);
    expect(debit).toBe(credit);
  });
});
