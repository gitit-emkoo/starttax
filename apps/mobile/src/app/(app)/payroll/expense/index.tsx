import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getPayrollExpenseJournal,
  getPayrollMonthStatus,
  postPayrollExpenseJournalConfirm,
  type PayrollExpenseJournalLine,
  type PayrollExpenseJournalSheet,
} from '@/api/endpoints/payroll';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { currentYearMonth, formatMonthLabel } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

function sideLabel(side: PayrollExpenseJournalLine['side']): string {
  return side === 'DEBIT' ? '차변' : '대변';
}

function formatLineAccount(line: PayrollExpenseJournalLine): string {
  if (line.subAccountTitle) {
    return `${line.accountTitle} · ${line.subAccountTitle}`;
  }
  return line.accountTitle;
}

function JournalSheetCard({
  sheet,
  isConfirmed,
}: {
  sheet: PayrollExpenseJournalSheet;
  isConfirmed: boolean;
}) {
  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.title}>
        {sheet.label}
        {isConfirmed ? ' (확정됨)' : ''}
      </Text>
      <View style={styles.linesBox}>
        {sheet.lines.map((line) => (
          <View key={`${sheet.slot}-${line.lineOrder}`} style={styles.lineRow}>
            <View style={styles.lineMain}>
              <Text style={styles.lineSide}>{sideLabel(line.side)}</Text>
              <Text style={styles.lineAccount}>{formatLineAccount(line)}</Text>
            </View>
            <Text style={styles.lineAmount}>{line.amount.toLocaleString()}원</Text>
          </View>
        ))}
      </View>
    </SurfaceCard>
  );
}

export default function PayrollExpenseScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { year, month } = currentYearMonth();
  const monthLabel = formatMonthLabel(year, month);

  const monthStatusQuery = useQuery({
    queryKey: queryKeys.payrollMonthStatus(year, month),
    queryFn: () => getPayrollMonthStatus(year, month),
  });

  const isFiled = monthStatusQuery.data?.filingStatus === 'FILED';

  const journalQuery = useQuery({
    queryKey: queryKeys.payrollExpenseJournal(year, month),
    queryFn: () => getPayrollExpenseJournal(year, month),
    enabled: isFiled,
  });

  const confirmMutation = useMutation({
    mutationFn: () => postPayrollExpenseJournalConfirm(year, month),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.payrollExpenseJournal(year, month),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.payrollMonthStatus(year, month),
        }),
        // 통장 업로드 게이트(bankUploadUnlocked)는 closing summary에 있음
        queryClient.invalidateQueries({ queryKey: ['closing'] }),
      ]);
    },
    onError: (error: Error) => {
      Alert.alert('확정 실패', error.message);
    },
  });

  function handleConfirm() {
    Alert.alert(
      '발생전표 확정',
      '급여·4대보험 발생전표를 확정할까요? 숫자 수정은 홈 급여 기초자료에서만 가능합니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '확정',
          onPress: () => confirmMutation.mutate(),
        },
      ],
    );
  }

  if (monthStatusQuery.isLoading) {
    return (
      <>
        <Stack.Screen options={{ title: '급여 비용처리' }} />
        <ActivityIndicator style={styles.loader} color={colors.primary} />
      </>
    );
  }

  if (!isFiled) {
    return (
      <>
        <Stack.Screen options={{ title: '급여 비용처리' }} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
          <SurfaceCard style={styles.card}>
            <Text style={styles.title}>원천세 신고를 먼저 완료해 주세요</Text>
            <Text style={styles.hint}>
              {monthLabel} 급여 비용처리(발생전표 확인)는 원천세 신고 완료
              후에 가능합니다. 신고 섹션에서 홈택스 입력 후 「홈택스 신고
              완료」를 눌러 주세요.
            </Text>
            <PrimaryButton
              title="신고 · 원천세로 이동"
              onPress={() => router.push('/filing/withholding' as '/closing')}
            />
          </SurfaceCard>
        </ScrollView>
      </>
    );
  }

  const journal = journalQuery.data;
  const isConfirmed = journal?.status === 'CONFIRMED';

  return (
    <>
      <Stack.Screen options={{ title: '급여 비용처리' }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <Text style={styles.lead}>
          {monthLabel} 발생전표를 확인합니다. 급여·4대보험 숫자는 홈 급여
          기초자료에서만 수정할 수 있습니다.
        </Text>

        {journalQuery.isLoading ? (
          <SurfaceCard style={styles.card}>
            <ActivityIndicator color={colors.primary} />
          </SurfaceCard>
        ) : journal && (journal.journals?.length ?? journal.lines.length) > 0 ? (
          <>
            {journal.totals.totalGross > 0 ? (
              <Text style={styles.summaryLine}>
                총급여 {journal.totals.totalGross.toLocaleString()}원 · 4대보험
                회사부담 {journal.totals.totalEmployerInsurance.toLocaleString()}
                원
              </Text>
            ) : null}
            {(journal.journals?.length
              ? journal.journals
              : [
                  {
                    slot: 'SALARY' as const,
                    label: '발생전표',
                    journalEntryId: journal.journalEntryId ?? '',
                    lines: journal.lines,
                  },
                ]
            ).map((sheet) => (
              <JournalSheetCard
                key={sheet.slot}
                sheet={sheet}
                isConfirmed={isConfirmed}
              />
            ))}
            <SurfaceCard style={styles.card}>
              {!isConfirmed ? (
                <PrimaryButton
                  title="발생전표 확정 (3장)"
                  onPress={handleConfirm}
                  loading={confirmMutation.isPending}
                />
              ) : (
                <Text style={styles.confirmedHint}>
                  {journal.confirmedAt
                    ? `${new Date(journal.confirmedAt).toLocaleDateString('ko-KR')} 확정`
                    : '확정 완료'}
                </Text>
              )}
            </SurfaceCard>
          </>
        ) : (
          <SurfaceCard style={styles.card}>
            <Text style={styles.title}>발생전표 준비 중</Text>
            <Text style={styles.hint}>
              원천세 신고 직후 발생전표가 자동 생성됩니다. 잠시 후 다시
              확인해 주세요.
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
  loader: { marginTop: 40 },
  lead: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  card: { gap: 12 },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  summaryLine: { fontSize: 14, color: colors.textSecondary },
  linesBox: {
    gap: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.handle,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  lineMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineSide: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    width: 32,
  },
  lineAccount: { flex: 1, fontSize: 14, color: colors.text },
  lineAmount: { fontSize: 14, fontWeight: '600', color: colors.text },
  confirmedHint: { fontSize: 13, color: colors.textMuted },
});
