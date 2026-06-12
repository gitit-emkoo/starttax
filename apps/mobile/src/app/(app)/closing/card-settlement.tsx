import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getCardSettlementCandidates,
  getCardSettlementSuggestion,
  getCardPayableBalance,
  postConfirmCardSettlement,
} from '@/api/endpoints/reconciliation';
import { LedgerMonthClosedBanner } from '@/components/LedgerMonthClosedBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useActiveLedgerClosing } from '@/hooks/use-active-ledger-closing';
import { formatAmount, formatDate } from '@/lib/format';
import { alertLedgerMonthClosed } from '@/lib/ledger-edit-guard';
import { queryKeys } from '@/hooks/queries/keys';

export default function CardSettlementScreen() {
  const queryClient = useQueryClient();
  const { year, month, monthLabel, isMonthClosed } = useActiveLedgerClosing();
  const [preparingId, setPreparingId] = useState<string | null>(null);

  const candidatesQuery = useQuery({
    queryKey: queryKeys.cardSettlementCandidates(year, month),
    queryFn: () => getCardSettlementCandidates(year, month),
  });

  const balanceQuery = useQuery({
    queryKey: queryKeys.cardPayableBalance(),
    queryFn: () => getCardPayableBalance(),
  });

  const confirmMutation = useMutation({
    mutationFn: ({
      paymentEventId,
      acceptSuggestion,
    }: {
      paymentEventId: string;
      acceptSuggestion: boolean;
    }) => postConfirmCardSettlement(paymentEventId, { acceptSuggestion }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['closing'] });
      void queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.cardSettlementCandidates(year, month),
      });
      Alert.alert(
        '카드값 납부 확인 완료',
        '통장에서 나간 카드값이 반영되었습니다.',
      );
    },
    onError: (e: Error) =>
      Alert.alert(
        '처리할 수 없습니다',
        e.message || '카드값 납부 확인에 실패했습니다.',
      ),
  });

  const items = candidatesQuery.data?.items ?? [];
  const byCard = balanceQuery.data?.byCard ?? [];

  function guardMonthOpen(): boolean {
    if (!isMonthClosed) return true;
    alertLedgerMonthClosed(month);
    return false;
  }

  function showLegacyConfirmDialog(id: string, merchant: string, amount: number) {
    if (!guardMonthOpen()) return;
    Alert.alert(
      '카드값 납부 맞아요?',
      `${merchant}\n통장 출금 ${formatAmount(amount)}원\n\n등록한 법인카드 대금이 맞는지 확인해 주세요.`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '맞아요',
          onPress: () =>
            confirmMutation.mutate({
              paymentEventId: id,
              acceptSuggestion: false,
            }),
        },
      ],
    );
  }

  function confirmCandidate(id: string, merchant: string, amount: number) {
    if (!guardMonthOpen()) return;
    void (async () => {
      setPreparingId(id);
      try {
        const suggestion = await getCardSettlementSuggestion(id);
        setPreparingId(null);
        const body =
          suggestion.confidence === 'HIGH'
            ? `${merchant}\n통장 출금 ${formatAmount(amount)}원\n\n${suggestion.userMessage}`
            : `${merchant}\n통장 출금 ${formatAmount(amount)}원\n\n${suggestion.userMessage}\n\n그래도 카드값 납부로 확인할까요? (출금월 기준 1줄 기록)`;

        Alert.alert('카드값 납부 맞아요?', body, [
          { text: '취소', style: 'cancel' },
          {
            text: '맞아요',
            onPress: () =>
              confirmMutation.mutate({
                paymentEventId: id,
                acceptSuggestion: suggestion.confidence === 'HIGH',
              }),
          },
        ]);
      } catch (e) {
        setPreparingId(null);
        const message = e instanceof Error ? e.message : '';
        const suggestionUnavailable =
          message.includes('/suggestion') ||
          message.includes('Cannot GET') ||
          message.includes('Not Found');

        if (suggestionUnavailable) {
          showLegacyConfirmDialog(id, merchant, amount);
          return;
        }

        Alert.alert(
          '확인할 수 없습니다',
          message || '카드값 제안을 불러오지 못했습니다.',
        );
      }
    })();
  }

  return (
    <>
      <Stack.Screen options={{ title: '카드값 납부 확인' }} />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.period}>{monthLabel}</Text>
        {isMonthClosed ? <LedgerMonthClosedBanner monthLabel={monthLabel} /> : null}
        <Text style={styles.hint}>
          통장에서 나간 카드값입니다. 비용 입력이 아니라, 등록한 법인카드 대금이
          맞는지만 확인하면 됩니다.
        </Text>

        {byCard.length > 0 ? (
          <View style={styles.balanceCard}>
            <Text style={styles.balanceTitle}>아직 갚을 카드값</Text>
            {byCard.map((row) => (
              <Text key={row.paymentCardId || row.subAccountTitle} style={styles.balanceLine}>
                {row.issuerName} {formatAmount(row.balance)}원
              </Text>
            ))}
          </View>
        ) : null}

        {candidatesQuery.isLoading ? (
          <ActivityIndicator style={styles.loader} />
        ) : items.length === 0 ? (
          <Text style={styles.empty}>
            {monthLabel}에 확인할 카드값 납부 건이 없습니다.
          </Text>
        ) : (
          items.map((item) => (
            <View key={item.id} style={styles.card}>
              <Text style={styles.date}>{formatDate(item.paymentDate)}</Text>
              <Text style={styles.merchant}>{item.merchantName}</Text>
              <Text style={styles.amount}>
                {formatAmount(item.amount)}원
              </Text>
              <PrimaryButton
                title="카드값 납부 맞아요"
                loading={
                  preparingId === item.id ||
                  (confirmMutation.isPending &&
                    confirmMutation.variables?.paymentEventId === item.id)
                }
                disabled={
                  isMonthClosed ||
                  preparingId === item.id ||
                  (confirmMutation.isPending &&
                    confirmMutation.variables?.paymentEventId === item.id)
                }
                onPress={() => {
                  if (
                    preparingId !== null ||
                    confirmMutation.isPending
                  ) {
                    return;
                  }
                  confirmCandidate(item.id, item.merchantName, item.amount);
                }}
              />
            </View>
          ))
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
  balanceCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  balanceTitle: { fontSize: 14, fontWeight: '700', marginBottom: 8, color: '#0f172a' },
  balanceLine: { fontSize: 14, color: '#334155', marginBottom: 4 },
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
  amount: { fontSize: 18, fontWeight: '700', marginVertical: 10 },
});
