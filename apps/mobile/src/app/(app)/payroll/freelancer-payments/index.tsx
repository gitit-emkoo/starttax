import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from '@react-navigation/native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getPaymentStatementForPaymentMonth } from '@/api/endpoints/payment-statement';
import { FreelancerPaymentEditor } from '@/components/payroll/FreelancerPaymentEditor';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { freelancerFilingDueHint } from '@/lib/freelancer-payment-display';
import { formatMonthLabel, parseYearMonthParams } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

export default function FreelancerPaymentsScreen() {
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ year?: string; month?: string }>();
  const { year, month } = useMemo(
    () => parseYearMonthParams(params.year, params.month),
    [params.year, params.month],
  );
  const monthLabel = formatMonthLabel(year, month);

  const paymentMonthQuery = useQuery({
    queryKey: queryKeys.paymentStatementPaymentMonth(year, month),
    queryFn: () => getPaymentStatementForPaymentMonth(year, month),
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['payment-statements'] });
  }, [queryClient]);

  useFocusEffect(
    useCallback(() => {
      void paymentMonthQuery.refetch();
    }, [paymentMonthQuery.refetch]),
  );

  if (paymentMonthQuery.isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const data = paymentMonthQuery.data;
  const filing = data?.filing;
  const lines = filing?.lines ?? [];

  return (
    <>
      <Stack.Screen options={{ title: '지급명세서 (프리랜서/용역)' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <SurfaceCard>
          <Text style={styles.period}>{monthLabel} 지급분</Text>
          <Text style={styles.hint}>
            프리랜서·용역 지급이 있으면 이 달에 등록해 두세요. 데이터는 누적
            저장되며, 다음 달 신고 섹션에서 간이지급명세서(사업소득)로
            이어집니다.
          </Text>
          <Text style={styles.dueHint}>
            {freelancerFilingDueHint(year, month)}
          </Text>
        </SurfaceCard>

        <FreelancerPaymentEditor
          paymentYear={year}
          paymentMonth={month}
          editable={data?.editable ?? true}
          lines={lines}
          onChanged={invalidate}
        />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: spacing.screen, gap: spacing.gap, paddingBottom: 40 },
  period: { fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 8 },
  hint: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  dueHint: {
    fontSize: 13,
    color: colors.primary,
    marginTop: 10,
    fontWeight: '600',
  },
});
