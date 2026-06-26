import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from '@react-navigation/native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getInsuranceTotalSalary,
  isInsuranceTotalSalaryEdiPayload,
  postInsuranceTotalSalaryFiled,
  postInsuranceTotalSalaryPrepare,
} from '@/api/endpoints/insurance-total-salary';
import { InsuranceTotalSalaryAggregationCard } from '@/components/filing/InsuranceTotalSalaryAggregationCard';
import { InsuranceTotalSalaryEdiReadyCard } from '@/components/filing/InsuranceTotalSalaryEdiReadyCard';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { employedIncomeTaxYearForFilingSeason } from '@/lib/filing-calendar';
import { colors, spacing } from '@/theme/design';

/** 신고 시즌 — FILED 급여대장 연간 합산 → EDI 안내 */
export default function AnnualPayrollFilingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ year?: string }>();
  const fiscalYear = useMemo(() => {
    const fromParam = Number(params.year);
    if (fromParam > 0) return fromParam;
    return employedIncomeTaxYearForFilingSeason();
  }, [params.year]);

  const dataQuery = useQuery({
    queryKey: queryKeys.insuranceTotalSalary(fiscalYear),
    queryFn: () => getInsuranceTotalSalary(fiscalYear),
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ['insurance-total-salary'],
    });
  }, [queryClient]);

  useFocusEffect(
    useCallback(() => {
      void dataQuery.refetch();
    }, [dataQuery.refetch]),
  );

  const prepareMutation = useMutation({
    mutationFn: () => postInsuranceTotalSalaryPrepare(fiscalYear),
    onSuccess: invalidate,
  });

  const filedMutation = useMutation({
    mutationFn: () =>
      postInsuranceTotalSalaryFiled(dataQuery.data!.filing!.id),
    onSuccess: async (result) => {
      await invalidate();
      Alert.alert('신고 완료', result.message, [
        { text: '확인', onPress: () => router.replace('/(app)/home') },
      ]);
    },
  });

  if (dataQuery.isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const data = dataQuery.data;
  const filing = data?.filing;
  const isFiled = filing?.status === 'FILED';
  const isReady = filing?.status === 'READY_TO_FILE';
  const ediPayload =
    filing?.ediPayload && isInsuranceTotalSalaryEdiPayload(filing.ediPayload)
      ? filing.ediPayload
      : null;

  return (
    <>
      <Stack.Screen options={{ title: '보수총액 신고' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <SurfaceCard>
          <Text style={styles.period}>{data?.fiscalYearLabel} 귀속</Text>
          {!isFiled ? (
            <Text style={styles.hint}>
              발행된 급여대장(원천세 FILED)을 연간 합산합니다. 고용·산재보험
              보수총액은 {data?.filingDueLabel}까지 토탈서비스에서 제출합니다.
            </Text>
          ) : null}
        </SurfaceCard>

        {!data?.hasPayrollData ? (
          <SurfaceCard compact style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              아직 FILED된 급여대장이 없습니다.{'\n'}
              원천세 신고를 완료하면 월별로 쌓입니다.
            </Text>
          </SurfaceCard>
        ) : !isReady && !isFiled ? (
          <InsuranceTotalSalaryAggregationCard
            aggregation={data.aggregation}
            filed={false}
          />
        ) : null}

        {data?.hasPayrollData && !isFiled && !isReady ? (
          <PrimaryButton
            title="신고값 준비"
            loading={prepareMutation.isPending}
            onPress={() => prepareMutation.mutate()}
          />
        ) : null}

        {!data?.hasPayrollData && !isFiled && !isReady ? (
          <PrimaryButton
            title="근로자 없음 신고값 준비"
            variant="secondary"
            loading={prepareMutation.isPending}
            onPress={() => prepareMutation.mutate()}
          />
        ) : null}

        {isReady && !isFiled && filing ? (
          <>
            <Text style={styles.guide}>
              {ediPayload?.guideMessage ??
                '토탈서비스에 아래 값을 입력한 뒤 「EDI 신고 완료」를 눌러 주세요.'}
            </Text>
            {ediPayload ? (
              <InsuranceTotalSalaryEdiReadyCard
                filing={filing}
                payload={ediPayload}
              />
            ) : null}
            <PrimaryButton
              title="신고값 다시 계산"
              variant="secondary"
              loading={prepareMutation.isPending}
              onPress={() => prepareMutation.mutate()}
            />
            <PrimaryButton
              title="EDI 신고 완료"
              loading={filedMutation.isPending}
              onPress={() => {
                Alert.alert(
                  '신고 완료',
                  '토탈서비스에서 제출을 마친 뒤 눌러 주세요.',
                  [
                    { text: '취소', style: 'cancel' },
                    { text: '완료', onPress: () => filedMutation.mutate() },
                  ],
                );
              }}
            />
          </>
        ) : null}

        {isFiled && filing && ediPayload ? (
          <>
            <InsuranceTotalSalaryEdiReadyCard
              filing={filing}
              payload={ediPayload}
              filed
            />
            <Text style={styles.filedFooter}>신고 완료</Text>
          </>
        ) : null}

        <ErrorBanner
          error={prepareMutation.error ?? filedMutation.error ?? dataQuery.error}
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
  guide: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  emptyCard: { backgroundColor: colors.background },
  emptyText: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
    textAlign: 'center',
  },
  filedFooter: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.okText,
    textAlign: 'center',
    paddingVertical: 8,
  },
});
