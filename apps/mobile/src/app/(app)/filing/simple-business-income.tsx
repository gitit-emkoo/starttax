import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from '@react-navigation/native';
import { Stack, useRouter } from 'expo-router';
import { useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getPaymentStatementCurrent,
  isSimpleBusinessIncomeHometaxPayload,
  postPaymentStatementFiled,
  postPaymentStatementPrepare,
} from '@/api/endpoints/payment-statement';
import { ErrorBanner } from '@/components/ErrorBanner';
import { SimpleBusinessIncomeHometaxReadyCard } from '@/components/filing/SimpleBusinessIncomeHometaxReadyCard';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { formatAmount } from '@/lib/format';
import { colors, spacing } from '@/theme/design';

export default function SimpleBusinessIncomeFilingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const currentQuery = useQuery({
    queryKey: queryKeys.paymentStatementCurrent(),
    queryFn: getPaymentStatementCurrent,
  });

  const filing = currentQuery.data?.filing;
  const filingId = filing?.id;
  const isFiled = filing?.status === 'FILED';
  const isReady = filing?.status === 'READY_TO_FILE';
  const payload =
    filing?.hometaxPayload &&
    isSimpleBusinessIncomeHometaxPayload(filing.hometaxPayload)
      ? filing.hometaxPayload
      : null;

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['payment-statements'] });
  }, [queryClient]);

  useFocusEffect(
    useCallback(() => {
      void currentQuery.refetch();
    }, [currentQuery.refetch]),
  );

  const prepareMutation = useMutation({
    mutationFn: () => postPaymentStatementPrepare(filingId!),
    onSuccess: invalidate,
  });

  const filedMutation = useMutation({
    mutationFn: () => postPaymentStatementFiled(filingId!),
    onSuccess: async (data) => {
      await invalidate();
      Alert.alert('신고 완료', data.message, [
        { text: '확인', onPress: () => router.replace('/(app)/home') },
      ]);
    },
  });

  if (currentQuery.isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!currentQuery.data?.visible || !filing) {
    return (
      <>
        <Stack.Screen options={{ title: '간이지급명세서 (사업소득)' }} />
        <View style={styles.centered}>
          <Text style={styles.emptyText}>
            제출할 간이지급명세서가 없습니다.{'\n'}
            홈 급여 섹션에서 프리랜서·용역 지급을 등록해 주세요.
          </Text>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: '간이지급명세서 (사업소득)' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <SurfaceCard>
          <Text style={styles.period}>
            {currentQuery.data.paymentMonthLabel} 지급분
          </Text>
          {!isFiled ? (
            <Text style={styles.hint}>
              급여 섹션에 등록한 지급 내역을 바탕으로, 홈택스 어느 칸에 넣을지
              안내합니다. 원천세·부가세와 같이 홈택스 입력 후 「홈택스 신고
              완료」를 눌러 주세요.
            </Text>
          ) : null}
        </SurfaceCard>

        {!isFiled && filing.lines.length > 0 ? (
          <SurfaceCard compact style={styles.sourceCard}>
            <Text style={styles.sectionTitle}>앱 등록 내역 (근거)</Text>
            {filing.lines.map((line) => (
              <View key={line.id} style={styles.lineRow}>
                <Text style={styles.lineName}>{line.payeeName}</Text>
                <Text style={styles.lineMeta}>
                  지급 {formatAmount(Number(line.grossAmount))}원 · 원천{' '}
                  {formatAmount(Number(line.withholdingTax))}원
                </Text>
              </View>
            ))}
          </SurfaceCard>
        ) : null}

        {!isFiled && !isReady ? (
          <PrimaryButton
            title="신고값 준비"
            loading={prepareMutation.isPending}
            onPress={() => prepareMutation.mutate()}
          />
        ) : null}

        {isReady && !isFiled ? (
          <>
            <Text style={styles.guide}>
              {payload?.guideMessage ??
                '홈택스에 아래 값을 입력한 뒤 「홈택스 신고 완료」를 눌러 주세요.'}
            </Text>
            {payload ? (
              <SimpleBusinessIncomeHometaxReadyCard
                filing={filing}
                payload={payload}
              />
            ) : null}
            <PrimaryButton
              title="신고값 다시 계산"
              variant="secondary"
              loading={prepareMutation.isPending}
              onPress={() => prepareMutation.mutate()}
            />
            <PrimaryButton
              title="홈택스 신고 완료"
              loading={filedMutation.isPending}
              onPress={() => {
                Alert.alert(
                  '신고 완료',
                  '홈택스에서 제출을 마친 뒤 눌러 주세요.',
                  [
                    { text: '취소', style: 'cancel' },
                    {
                      text: '완료',
                      onPress: () => filedMutation.mutate(),
                    },
                  ],
                );
              }}
            />
          </>
        ) : null}

        {isFiled && payload ? (
          <>
            <SimpleBusinessIncomeHometaxReadyCard
              filing={filing}
              payload={payload}
              filed
            />
            <Text style={styles.filedFooter}>신고 완료</Text>
          </>
        ) : null}

        <ErrorBanner error={prepareMutation.error ?? filedMutation.error} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.screen,
  },
  emptyText: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  content: { padding: spacing.screen, gap: spacing.gap, paddingBottom: 40 },
  period: { fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 8 },
  hint: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  guide: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 10,
  },
  sourceCard: { backgroundColor: colors.background },
  lineRow: { marginBottom: 10 },
  lineName: { fontSize: 15, fontWeight: '600', color: colors.text },
  lineMeta: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  filedFooter: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.okText,
    textAlign: 'center',
    paddingVertical: 8,
  },
});
