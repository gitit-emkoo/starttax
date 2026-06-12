import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getClosingMonthlySummary } from '@/api/endpoints/closing';
import {
  currentYearMonth,
  formatLedgerMonthLabel,
  formatMonthLabel,
} from '@/lib/month';
import { queryKeys } from '@/hooks/queries/keys';
import { useSessionStore } from '@/stores/session.store';

export function useActiveLedgerClosing() {
  const corporationId = useSessionStore((s) => s.corporationId);
  const { year, month } = useMemo(() => currentYearMonth(), []);

  const summaryQuery = useQuery({
    queryKey: queryKeys.closingSummary(year, month),
    queryFn: () => getClosingMonthlySummary(year, month),
    enabled: !!corporationId,
  });

  const isMonthClosed = summaryQuery.data?.isMonthClosed === true;

  return {
    year,
    month,
    monthLabel: formatMonthLabel(year, month),
    ledgerMonthLabel: formatLedgerMonthLabel(month),
    isMonthClosed,
    summary: summaryQuery.data,
    summaryQuery,
  };
}
