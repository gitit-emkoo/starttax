import { useQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getIssuedPayrollLedgers } from '@/api/endpoints/payroll';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { formatAmount } from '@/lib/format';
import { formatMonthLabel } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

export default function IssuedPayrollLedgersScreen() {
  const router = useRouter();
  const listQuery = useQuery({
    queryKey: queryKeys.issuedPayrollLedgers(),
    queryFn: getIssuedPayrollLedgers,
  });

  return (
    <>
      <Stack.Screen options={{ title: '발행된 급여대장' }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <Text style={styles.lead}>
          원천세 신고를 완료(FILED)한 달의 급여대장입니다. 수정은 홈 급여대장
          기초자료에서 하며, 이미 발행된 달은 변경되지 않습니다.
        </Text>

        {listQuery.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : listQuery.data?.length ? (
          listQuery.data.map((item) => (
            <Pressable
              key={item.monthKey}
              onPress={() =>
                router.push({
                  pathname: '/payroll/issued/[year]/[month]',
                  params: {
                    year: String(item.year),
                    month: String(item.month),
                  },
                } as unknown as '/payroll/issued/[year]/[month]')
              }
            >
              <SurfaceCard style={styles.row}>
                <Text style={styles.rowTitle}>
                  {formatMonthLabel(item.year, item.month)} 급여대장
                </Text>
                <Text style={styles.rowMeta}>
                  총급여 {formatAmount(item.totalGross)}원 · 인원{' '}
                  {item.employeeCount}명
                </Text>
                <Text style={styles.rowMeta}>
                  원천세 {formatAmount(item.withholdingTax)}원 · 지방{' '}
                  {formatAmount(item.localTax)}원
                </Text>
              </SurfaceCard>
            </Pressable>
          ))
        ) : (
          <SurfaceCard style={styles.empty}>
            <Text style={styles.emptyTitle}>아직 발행된 급여대장이 없습니다</Text>
            <Text style={styles.emptyHint}>
              신고 섹션에서 원천세 신고를 완료하면 이 목록에 쌓입니다.
            </Text>
          </SurfaceCard>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.screen, gap: spacing.gap, paddingBottom: 40 },
  lead: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  row: { gap: 6 },
  rowTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  rowMeta: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  empty: { gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  emptyHint: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
});
