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
  phase: MonthlyTaskPhase;
  homeSection: MonthlyTaskHomeSection;
  route: MonthlyTaskRoute;
  enabled: boolean;
};

/** 홈 「이번 달 할 일」 ⓘ 바텀시트 — docs/22·29·32 */
export const MONTHLY_TASKS_FLOW_GUIDE = {
  title: '할 일 순서 안내',
  lead: '1번부터 순서대로 처리해야 마감·상계가 정확합니다.',
  phases: [
    {
      label: '① 발생 (1~4)',
      desc: '카드·세금계산서·현금영수증·매출을 업로드하고 회계확정합니다. 1·2번은 동시에 진행해도 됩니다.',
    },
    {
      label: '② 급여 비용 (5)',
      desc: '원천세 신고가 끝난 뒤 발생전표를 확인·확정합니다.',
    },
    {
      label: '③ 통장 (6)',
      desc: '앞 단계가 모두 ✓ 된 뒤 통장을 업로드하고 지급·상계를 맞춥니다.',
    },
    {
      label: '④ 마감 (7)',
      desc: '장부 상태를 확인한 뒤 홈 하단에서 월 마감을 진행합니다.',
    },
  ],
  footnote: '자세한 순서는 아래 번호 목록을 따라주세요.',
} as const;

/** docs/22 §3 + docs/29 + docs/32 */
export const MONTHLY_TASKS: MonthlyTaskDef[] = [
  {
    id: 'card_upload',
    order: 1,
    title: '법인카드 사용내역 업로드',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'CARD_CSV' },
    enabled: true,
  },
  {
    id: 'tax_invoice',
    order: 2,
    title: '홈택스 세금계산서 (매입/매출) 업로드',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'HOMETAX_EXCEL' },
    enabled: true,
  },
  {
    id: 'cash_receipt_purchase',
    order: 3,
    title: '홈택스 현금영수증 매입분 업로드',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'CASH_RECEIPT' },
    enabled: true,
  },
  {
    id: 'card_sales_upload',
    order: 4,
    title: '홈택스 카드/현금 매출내역 업로드',
    phase: 'expense_occurrence',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'HOMETAX_CARD_SALES' },
    enabled: true,
  },
  {
    id: 'payroll_expense',
    order: 5,
    title: '급여 비용 확정',
    phase: 'payroll_expense',
    homeSection: 'ledger',
    route: { kind: 'screen', pathname: '/payroll/expense' },
    enabled: true,
  },
  {
    id: 'bank_upload',
    order: 6,
    title: '법인 통장 내역 업로드',
    phase: 'bank_settlement',
    homeSection: 'ledger',
    route: { kind: 'upload', uploadType: 'BANK_CSV' },
    enabled: true,
  },
  {
    id: 'month_close',
    order: 7,
    title: '이번 달 장부 마감 상태',
    phase: 'close',
    homeSection: 'ledger',
    route: { kind: 'screen', pathname: '/closing' },
    enabled: true,
  },
];

export const LEDGER_MONTHLY_TASKS = MONTHLY_TASKS.filter(
  (t) => t.homeSection === 'ledger',
);
