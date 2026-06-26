import type { PaymentStatementFiling } from '@/api/endpoints/payment-statement';
import { PAYROLL_SECTION_COPY } from '@/constants/payrollSection';
import { formatAmount } from '@/lib/format';
import { filingCalendarMonthForPaymentMonth } from '@/lib/filing-calendar';
import { formatMonthLabel } from '@/lib/month';

export function freelancerPaymentRowSubtitle(input: {
  lineCount: number;
  totalPayment: string;
  filingStatus: PaymentStatementFiling['status'] | null;
}): string {
  if (input.lineCount === 0) {
    return PAYROLL_SECTION_COPY.freelancerRowEmpty;
  }
  const total = formatAmount(Number(input.totalPayment));
  if (input.filingStatus === 'FILED') {
    return `${input.lineCount}건 · ${total}원 · 신고 완료`;
  }
  return `${input.lineCount}건 · ${total}원 등록됨`;
}

export function freelancerFilingDueHint(
  paymentYear: number,
  paymentMonth: number,
): string {
  const due = filingCalendarMonthForPaymentMonth(paymentYear, paymentMonth);
  return `${formatMonthLabel(due.year, due.month)} 신고 섹션에서 제출`;
}
