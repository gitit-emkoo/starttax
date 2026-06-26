import { formatAmount } from '@/lib/format';

export function formatEmployedEmployeeMeta(row: {
  monthCount: number;
  grossSalary: number;
  withholdingTax: number;
  localTax: number;
}): string {
  const wh = row.withholdingTax + row.localTax;
  return `${row.monthCount}개월 · 총급여 ${formatAmount(row.grossSalary)}원 · 원천 ${formatAmount(wh)}원`;
}
