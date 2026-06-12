import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text } from 'react-native';
import { getIssuedPayrollLedger } from '@/api/endpoints/payroll';
import { PayrollLedgerSummaryCard } from '@/components/payroll/PayrollLedgerSummaryCard';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { formatIsoDateLabel } from '@/lib/date-input';
import { formatMonthLabel } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

export default function IssuedPayrollLedgerDetailScreen() {
  const { year: yearParam, month: monthParam } = useLocalSearchParams<{
    year: string;
    month: string;
  }>();
  const year = Number(yearParam);
  const month = Number(monthParam);

  const detailQuery = useQuery({
    queryKey: queryKeys.issuedPayrollLedger(year, month),
    queryFn: () => getIssuedPayrollLedger(year, month),
    enabled: Number.isFinite(year) && Number.isFinite(month),
  });

  const issuedLabel =
    detailQuery.data?.issuedAt != null
      ? formatIsoDateLabel(detailQuery.data.issuedAt.slice(0, 10))
      : null;

  return (
    <>
      <Stack.Screen
        options={{ title: `${formatMonthLabel(year, month)} 급여대장` }}
      />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        {detailQuery.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : detailQuery.data ? (
          <>
            <SurfaceCard style={styles.meta}>
              <Text style={styles.metaText}>
                신고 완료일: {issuedLabel ?? '—'}
              </Text>
              <Text style={styles.hint}>
                발행된 급여대장은 읽기 전용입니다. 숫자 변경은 홈 급여대장
                기초자료에서 하며, 다음 달부터 반영됩니다.
              </Text>
            </SurfaceCard>
            <PayrollLedgerSummaryCard
              year={year}
              month={month}
              lines={detailQuery.data.lines}
            />
          </>
        ) : (
          <Text style={styles.error}>급여대장을 불러오지 못했습니다.</Text>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.screen, gap: spacing.gap, paddingBottom: 40 },
  meta: { gap: 8 },
  metaText: { fontSize: 14, fontWeight: '600', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  error: { fontSize: 14, color: colors.textSecondary },
});
