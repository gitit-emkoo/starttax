/**
 * SSoT: docs/22, docs/29
 */
import type { UploadType } from '@/api/types';

export type MonthlyTaskId =
  | 'card_upload'
  | 'tax_invoice'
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
  '카드·세금계산서 → 원천세 신고 완료 후 급여 비용처리 → 통장(상계) → 마감 순서를 권장합니다.';

/** docs/22 §3 + docs/29 */
export const MONTHLY_TASKS: MonthlyTaskDef[] = [
  {
    id: 'card_upload',
    order: 1,
    title: '카드 내역 업로드',
    subtitle: '업로드 후 검토·회계확정까지 완료',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'CARD_CSV' },
    enabled: true,
  },
  {
    id: 'tax_invoice',
    order: 2,
    title: '세금계산서',
    subtitle: '매입·매출 업로드 후 검토·회계확정까지 완료',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'HOMETAX_EXCEL' },
    enabled: true,
  },
  {
    id: 'payroll_expense',
    order: 3,
    title: '급여 비용처리',
    subtitle: '원천세 신고 완료 후 발생전표 확인',
    phase: 'payroll_expense',
    homeSection: 'ledger',
    route: { kind: 'screen', pathname: '/payroll/expense' },
    enabled: true,
  },
  {
    id: 'bank_upload',
    order: 4,
    title: '통장 내역 업로드',
    subtitle: '카드·계산서 확정 후 이용 가능',
    phase: 'bank_settlement',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'BANK_CSV' },
    enabled: true,
  },
  {
    id: 'month_close',
    order: 5,
    title: '이번 달 장부 상태',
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
