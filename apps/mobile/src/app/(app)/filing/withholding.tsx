import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from '@react-navigation/native';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError } from '@/api/client';
import {
  getPayrollMonthStatus,
  getPayrollSnapshots,
  postPayrollSnapshotsConfirm,
  postPayrollSnapshotsPrepare,
  postPayrollSnapshotsReopen,
  putPayrollSnapshots,
} from '@/api/endpoints/payroll';
import {
  getWithholdingTaxFiling,
  postWithholdingTaxFiled,
} from '@/api/endpoints/withholding';
import { WithholdingHometaxReadyCard } from '@/components/filing/WithholdingHometaxReadyCard';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { formatAmount } from '@/lib/format';
import { currentYearMonth, formatMonthLabel, lastDayOfMonthIso } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

export default function WithholdingFilingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { year, month } = useMemo(() => currentYearMonth(), []);
  const monthLabel = formatMonthLabel(year, month);
  const prepareAttemptedRef = useRef(false);
  const [salaryPaid, setSalaryPaid] = useState(true);
  const [paymentDate, setPaymentDate] = useState(() =>
    lastDayOfMonthIso(year, month),
  );

  const monthStatusQuery = useQuery({
    queryKey: queryKeys.payrollMonthStatus(year, month),
    queryFn: () => getPayrollMonthStatus(year, month),
  });

  const snapshotsQuery = useQuery({
    queryKey: queryKeys.payrollSnapshots(year, month),
    queryFn: () => getPayrollSnapshots(year, month),
    enabled:
      monthStatusQuery.data?.setupStatus === 'SETUP_DONE' &&
      !monthStatusQuery.isLoading,
  });

  const prepareMutation = useMutation({
    mutationFn: () => postPayrollSnapshotsPrepare(year, month),
    onSuccess: async () => {
      await invalidatePayroll();
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      const lines = snapshotsQuery.data?.lines;
      if (!lines?.length) {
        throw new Error('급여 스냅샷이 없습니다.');
      }
      await putPayrollSnapshots({
        year,
        month,
        lines: lines.map((line) => ({
          employeeId: line.employeeId,
          grossSalary: line.grossSalary,
          nonTaxableAmount: line.nonTaxableAmount,
          paymentStatus: salaryPaid ? 'PAID' : 'ACCRUED_UNPAID',
          paymentDate: salaryPaid ? paymentDate : undefined,
        })),
      });
      return postPayrollSnapshotsConfirm(year, month);
    },
    onSuccess: async () => {
      await invalidatePayroll();
    },
  });

  const reopenMutation = useMutation({
    mutationFn: () => postPayrollSnapshotsReopen(year, month),
    onSuccess: async () => {
      prepareAttemptedRef.current = false;
      await invalidatePayroll();
    },
  });

  const filingQuery = useQuery({
    queryKey: queryKeys.withholdingTax(year, month),
    queryFn: () => getWithholdingTaxFiling(year, month),
    enabled:
      monthStatusQuery.data?.filingStatus === 'READY' ||
      monthStatusQuery.data?.filingStatus === 'FILED',
    retry: false,
  });

  const markFiledMutation = useMutation({
    mutationFn: () => postWithholdingTaxFiled(year, month),
    onSuccess: async () => {
      await invalidatePayroll();
      Alert.alert(
        '신고 완료',
        '이번 달 원천세 신고가 마감되었습니다. 홈에서 확인할 수 있습니다.',
        [{ text: '확인', onPress: () => router.replace('/(app)/home') }],
      );
    },
  });

  async function invalidatePayroll() {
    await queryClient.invalidateQueries({
      queryKey: queryKeys.payrollSnapshots(year, month),
    });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.payrollMonthStatus(year, month),
    });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.withholdingTax(year, month),
    });
    await queryClient.invalidateQueries({ queryKey: queryKeys.employees() });
  }

  useFocusEffect(
    useCallback(() => {
      prepareAttemptedRef.current = false;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.payrollMonthStatus(year, month),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.payrollSnapshots(year, month),
      });
    }, [queryClient, year, month]),
  );

  useFocusEffect(
    useCallback(() => {
      if (monthStatusQuery.data?.setupStatus !== 'SETUP_DONE') return;
      if (monthStatusQuery.data?.filingStatus === 'READY') return;
      if (monthStatusQuery.data?.filingStatus === 'FILED') return;
      if (prepareAttemptedRef.current || prepareMutation.isPending) return;
      prepareAttemptedRef.current = true;
      prepareMutation.mutate();
    }, [
      monthStatusQuery.data?.setupStatus,
      monthStatusQuery.data?.filingStatus,
      prepareMutation.isPending,
    ]),
  );

  async function goToSetupForChange() {
    const fs = monthStatusQuery.data?.filingStatus;
    if (fs === 'READY' || fs === 'FILED') {
      await reopenMutation.mutateAsync();
    }
    router.push({
      pathname: '/payroll/setup',
      params: { from: 'withholding' },
    } as '/closing');
  }

  function promptGoToSetupForChange() {
    Alert.alert(
      '급여/보험 수정',
      '숫자는 홈 「급여」에서 수정합니다. 원천세 화면에서는 바꿀 수 없어요.',
      [
        { text: '취소', style: 'cancel' },
        { text: '급여로 이동', onPress: () => void goToSetupForChange() },
      ],
    );
  }

  function confirmMarkFiled() {
    Alert.alert(
      '신고 완료',
      `${monthLabel} 급여대장이 발행됩니다. 이후 이 달 숫자는 그대로 유지됩니다. 수정하려면 마감 취소 후 다시 진행해 주세요.`,
      [
        { text: '취소', style: 'cancel' },
        { text: '신고 완료', onPress: () => markFiledMutation.mutate() },
      ],
    );
  }

  const filingStatus = monthStatusQuery.data?.filingStatus;
  const setupRequired = monthStatusQuery.data?.setupStatus === 'SETUP_REQUIRED';
  const isReady = filingStatus === 'READY';
  const isFiled = filingStatus === 'FILED';
  const showHometaxValues =
    (isReady || isFiled) && filingQuery.data != null;
  const showConfirm =
    !setupRequired &&
    !isReady &&
    !isFiled &&
    snapshotsQuery.data &&
    snapshotsQuery.data.lines.length > 0;

  const setupIncomplete =
    monthStatusQuery.error instanceof ApiError &&
    monthStatusQuery.error.code === 'PAYROLL_SETUP_INCOMPLETE';

  const changeLoading = reopenMutation.isPending;

  return (
    <>
      <Stack.Screen options={{ title: '원천세 신고' }} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.container,
          setupRequired && styles.containerSetupRequired,
        ]}
      >
        {monthStatusQuery.isLoading || prepareMutation.isPending ? (
          <ActivityIndicator color={colors.primary} style={styles.loader} />
        ) : setupRequired ? (
          <SurfaceCard style={styles.card}>
            <Text style={styles.cardTitle}>기초자료 등록이 필요합니다</Text>
            <Text style={styles.hint}>
              원천세 신고 전에 대표/직원 기본급과 공제 정보를 등록해 주세요.
            </Text>
            <PrimaryButton
              title="기초자료 등록"
              onPress={() => router.push('/payroll/setup' as '/closing')}
            />
          </SurfaceCard>
        ) : showConfirm ? (
          <>
            <SurfaceCard style={styles.card}>
              <Text style={styles.cardTitle}>이번 달도 지난달과 같나요?</Text>
              <Text style={styles.hint}>
                급여/4대보험에 등록된 기본값으로 계산했습니다. 변동이 없으면
                「맞아요」, 바뀐 항목이 있으면 「변동 있어요」를 눌러 기초자료를
                수정한 뒤 다시 확인해 주세요.
              </Text>
              {snapshotsQuery.data?.lines.map((line) => (
                <View key={line.employeeId} style={styles.lineBox}>
                  <View style={styles.lineTitleRow}>
                    <Text style={styles.lineName}>{line.employeeName}</Text>
                    {line.isRepresentative ? (
                      <View style={styles.repBadge}>
                        <Text style={styles.repBadgeText}>대표</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.lineMeta}>
                    총급여 {formatAmount(line.grossSalary)}원 / 원천세{' '}
                    {formatAmount(line.withholdingTax)}원 / 지방{' '}
                    {formatAmount(line.localTax)}원
                  </Text>
                </View>
              ))}
            </SurfaceCard>
            <SurfaceCard style={styles.card}>
              <Text style={styles.cardTitle}>급여 지급</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>이번 달 급여 지급 완료</Text>
                <Switch value={salaryPaid} onValueChange={setSalaryPaid} />
              </View>
              {salaryPaid ? (
                <>
                  <Text style={styles.fieldLabel}>지급일 (홈택스 지급연월)</Text>
                  <TextInput
                    style={styles.input}
                    value={paymentDate}
                    onChangeText={setPaymentDate}
                    placeholder="YYYY-MM-DD"
                  />
                </>
              ) : (
                <Text style={styles.hint}>
                  미지급이어도 귀속월 원천세 신고값에는 포함됩니다.
                </Text>
              )}
            </SurfaceCard>
            <PrimaryButton
              title="맞아요"
              loading={confirmMutation.isPending}
              onPress={() => confirmMutation.mutate()}
            />
            <PrimaryButton
              title="변동 있어요"
              variant="secondary"
              loading={changeLoading}
              onPress={() => promptGoToSetupForChange()}
            />
            <ErrorBanner error={confirmMutation.error ?? reopenMutation.error} />
          </>
        ) : showHometaxValues ? (
          <>
            {isFiled ? (
              <SurfaceCard style={styles.filedBanner}>
                <Text style={styles.filedBannerTitle}>원천세 신고 완료</Text>
                <Text style={styles.hint}>
                  이 귀속월 원천세가 마감되었습니다. 수정하려면 「변동
                  있어요」로 마감을 취소한 뒤 다시 진행해 주세요.
                </Text>
              </SurfaceCard>
            ) : (
              <Text style={styles.guide}>
                홈택스에 아래 값을 입력한 뒤 「홈택스 신고 완료」를 눌러
                주세요.
              </Text>
            )}
            <WithholdingHometaxReadyCard
              filing={filingQuery.data!}
              snapshotLines={snapshotsQuery.data?.lines ?? []}
            />
            {isReady ? (
              <PrimaryButton
                title="홈택스 신고 완료"
                loading={markFiledMutation.isPending}
                onPress={confirmMarkFiled}
              />
            ) : null}
            {!isFiled ? (
              <PrimaryButton
                title="변동 있어요"
                variant="secondary"
                loading={changeLoading}
                onPress={() => promptGoToSetupForChange()}
              />
            ) : (
              <PrimaryButton
                title="변동 있어요 (마감 취소)"
                variant="secondary"
                loading={changeLoading}
                onPress={() => void goToSetupForChange()}
              />
            )}
            <ErrorBanner error={markFiledMutation.error ?? reopenMutation.error} />
          </>
        ) : (
          <>
            <ErrorBanner error={snapshotsQuery.error ?? monthStatusQuery.error} />
            {setupIncomplete ? (
              <PrimaryButton
                title="기초자료 등록"
                onPress={() => router.push('/payroll/setup' as '/closing')}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.screen, gap: spacing.gap, paddingBottom: 40 },
  containerSetupRequired: {
    flexGrow: 1,
    paddingTop: 56,
  },
  loader: { marginTop: 24 },
  card: { gap: 10 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  guide: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
    lineHeight: 20,
  },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  lineBox: {
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.handle,
  },
  lineName: { fontSize: 15, fontWeight: '600', color: colors.text },
  lineTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  repBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  repBadgeText: { fontSize: 12, fontWeight: '600', color: colors.primary },
  lineMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  input: {
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
  },
  filedBanner: {
    gap: 6,
    backgroundColor: colors.primarySoft,
  },
  filedBannerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
  },
});
