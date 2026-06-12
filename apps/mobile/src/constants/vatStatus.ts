import type { VatStatus } from '@/api/types';

export const VAT_STATUS_LABEL: Record<string, string> = {
  DEDUCTIBLE: '공제',
  NON_DEDUCTIBLE: '불공제',
  EXEMPT: '면세',
  ZERO_RATED: '영세',
  OUT_OF_SCOPE: '대상 외',
};
