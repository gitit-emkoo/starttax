import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getMisclassifiedBankExpenses,
  postBatchRepairConfirm,
  postRepairMisclassifiedBankExpense,
} from '@/api/endpoints/reconciliation';
import { LedgerMonthClosedBanner } from '@/components/LedgerMonthClosedBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useActiveLedgerClosing } from '@/hooks/use-active-ledger-closing';
import { formatAmount, formatDate } from '@/lib/format';
import { alertLedgerMonthClosed } from '@/lib/ledger-edit-guard';
import { parseYearMonthParams } from '@/lib/month';
import { queryKeys } from '@/hooks/queries/keys';

export default function MisclassifiedRepairScreen() {
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ year?: string; month?: string }>();
  const activeLedger = useActiveLedgerClosing();
  const parsed = useMemo(
    () => parseYearMonthParams(params.year, params.month),
    [params.year, params.month],
  );
  const year = parsed.year;
  const month = parsed.month;
  const monthLabel = `${year}년 ${month}월`;
  const isMonthClosed =
    year === activeLedger.year &&
    month === activeLedger.month &&
    activeLedger.isMonthClosed;

  const listQuery = useQuery({
    queryKey: queryKeys.misclassifiedBankExpenses(year, month),
    queryFn: () => getMisclassifiedBankExpenses(year, month),
  });

  const repairMutation = useMutation({
    mutationFn: (transactionId: string) =>
      postRepairMisclassifiedBankExpense(transactionId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['closing'] });
      void queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      void listQuery.refetch();
      Alert.alert('수리 완료', '카드값 납부 확인 흐름으로 되돌렸습니다.');
    },
    onError: (e: Error) => Alert.alert('수리할 수 없습니다', e.message),
  });

  const batchMutation = useMutation({
    mutationFn: () => postBatchRepairConfirm(year, month),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['closing'] });
      void queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      void listQuery.refetch();
      Alert.alert(
        '일괄 수리 완료',
        `${data.repairedCount}건을 카드값 납부 흐름으로 되돌렸습니다.`,
      );
    },
    onError: (e: Error) => Alert.alert('일괄 수리할 수 없습니다', e.message),
  });

  const items = listQuery.data?.items ?? [];

  function confirmBatchRepair() {
    if (isMonthClosed) {
      alertLedgerMonthClosed(month);
      return;
    }
    Alert.alert(
      '오분류 일괄 수리',
      `${items.length}건의 통장 카드대금을 카드값 납부 흐름으로 되돌릴까요?`,
      [
        { text: '취소', style: 'cancel' },
        { text: '되돌리기', onPress: () => batchMutation.mutate() },
      ],
    );
  }

  function confirmSingleRepair(
    transactionId: string,
    merchantName: string,
    amount: number,
  ) {
    if (isMonthClosed) {
      alertLedgerMonthClosed(month);
      return;
    }
    Alert.alert(
      '오분류 수리',
      `${merchantName}\n${formatAmount(amount)}원\n\n카드값 납부 확인 흐름으로 되돌릴까요?`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '되돌리기',
          onPress: () => repairMutation.mutate(transactionId),
        },
      ],
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: '통장 카드대금 오분류' }} />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.period}>{monthLabel}</Text>
        {isMonthClosed ? <LedgerMonthClosedBanner monthLabel={monthLabel} /> : null}
        <Text style={styles.hint}>
          통장에서 나간 카드대금이 비용으로 처리된 건입니다. 수리하면 카드값 납부
          확인 화면에서 다시 처리할 수 있습니다.
        </Text>

        {listQuery.isLoading ? (
          <ActivityIndicator style={styles.loader} />
        ) : items.length === 0 ? (
          <Text style={styles.empty}>수리할 오분류 건이 없습니다.</Text>
        ) : (
          <>
            {items.length > 1 ? (
              <PrimaryButton
                title={`${items.length}건 일괄 수리`}
                variant="secondary"
                loading={batchMutation.isPending}
                disabled={isMonthClosed || batchMutation.isPending}
                onPress={confirmBatchRepair}
              />
            ) : null}

            {items.map((item) => (
              <View key={item.transactionId} style={styles.card}>
                <Text style={styles.date}>{formatDate(item.transactionDate)}</Text>
                <Text style={styles.merchant}>{item.merchantName}</Text>
                <Text style={styles.amount}>{formatAmount(item.amount)}원</Text>
                {item.expenseAccountTitle ? (
                  <Text style={styles.wrongAccount}>
                    잘못 처리됨: {item.expenseAccountTitle}
                  </Text>
                ) : null}
                <PrimaryButton
                  title="카드값 납부로 되돌리기"
                  loading={
                    repairMutation.isPending &&
                    repairMutation.variables === item.transactionId
                  }
                  disabled={isMonthClosed || batchMutation.isPending}
                  onPress={() =>
                    confirmSingleRepair(
                      item.transactionId,
                      item.merchantName,
                      item.amount,
                    )
                  }
                />
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: 16, paddingBottom: 40 },
  period: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  hint: { fontSize: 13, color: '#64748b', marginBottom: 16, lineHeight: 20 },
  loader: { marginTop: 24 },
  empty: { textAlign: 'center', color: '#94a3b8', marginTop: 40 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  date: { fontSize: 13, color: '#64748b' },
  merchant: { fontSize: 16, fontWeight: '600', marginTop: 4 },
  amount: { fontSize: 18, fontWeight: '700', marginVertical: 8 },
  wrongAccount: { fontSize: 13, color: '#b45309', marginBottom: 10 },
});
