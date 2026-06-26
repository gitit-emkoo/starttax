/**
 * SSoT: docs/22, docs/29, docs/32
 */
import type { UploadType } from '@/api/types';

export type MonthlyTaskId =
  | 'card_upload'
  | 'tax_invoice'
  | 'cash_receipt_purchase'
  | 'card_sales_upload'
  | 'payroll_expense'
  | 'bank_upload'
  | 'month_close';

export type MonthlyTaskPhase =
  | 'expense_occurrence'
  | 'payroll_expense'
  | 'bank_settlement'
  | 'close';

export type MonthlyTaskHomeSection = 'ledger';

export type MonthlyTaskRoute =
  | { kind: 'upload'; uploadType: UploadType; taxFlow?: 'purchase' | 'sales' }
  | { kind: 'screen'; pathname: string; params?: Record<string, string> }
  | { kind: 'none' };

export type MonthlyTaskDef = {
  id: MonthlyTaskId;
  order: number;
  title: string;
  subtitle: string;
  phase: MonthlyTaskPhase;
  homeSection: MonthlyTaskHomeSection;
  route: MonthlyTaskRoute;
  enabled: boolean;
};

export const MONTHLY_FLOW_GUIDE_MESSAGE =
  '법인카드 → 세금계산서 → 현금영수증 매입 → (매출) → 원천세 후 급여 → 통장 → 마감 순서를 권장합니다.';

/** docs/22 §3 + docs/29 + docs/32 */
export const MONTHLY_TASKS: MonthlyTaskDef[] = [
  {
    id: 'card_upload',
    order: 1,
    title: '법인카드 사용내역 업로드',
    subtitle: '법인카드 매입 — 업로드 후 검토·회계확정',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'CARD_CSV' },
    enabled: true,
  },
  {
    id: 'tax_invoice',
    order: 2,
    title: '홈택스 세금계산서 (매입/매출) 업로드',
    subtitle: '매입·매출 업로드 후 검토·회계확정 · 없으면 해당 없음',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'HOMETAX_EXCEL' },
    enabled: true,
  },
  {
    id: 'cash_receipt_purchase',
    order: 3,
    title: '홈택스 현금영수증 매입분 업로드',
    subtitle: '현금 지출 매입 — 업로드 후 검토·회계확정 · 없으면 해당 없음',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'CASH_RECEIPT' },
    enabled: true,
  },
  {
    id: 'card_sales_upload',
    order: 4,
    title: '홈택스 카드/현금 매출내역 업로드',
    subtitle: 'B2C 매출 (3) — 있으면 업로드 · 없으면 해당 없음',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'HOMETAX_CARD_SALES' },
    enabled: true,
  },
  {
    id: 'payroll_expense',
    order: 5,
    title: '급여 비용 확정',
    subtitle: '원천세 신고 완료 후 발생전표 확인',
    phase: 'payroll_expense',
    homeSection: 'ledger',
    route: { kind: 'screen', pathname: '/payroll/expense' },
    enabled: true,
  },
  {
    id: 'bank_upload',
    order: 6,
    title: '법인 통장 내역 업로드',
    subtitle: '카드·계산서 확정 후 이용 가능',
    phase: 'bank_settlement',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'BANK_CSV' },
    enabled: true,
  },
  {
    id: 'month_close',
    order: 7,
    title: '이번 달 장부 마감 상태',
    subtitle: '수금·선수금·카드값 등 확인 — 마감은 홈 하단에서',
    phase: 'close',
    homeSection: 'ledger',
    route: { kind: 'screen', pathname: '/closing' },
    enabled: true,
  },
];

export const LEDGER_MONTHLY_TASKS = MONTHLY_TASKS.filter(
  (t) => t.homeSection === 'ledger',
);
