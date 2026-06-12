import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getApPaymentCandidates,
  getApPayableBalance,
  getArCollectionCandidates,
  getArAdvanceReceivedBalance,
  getArReceivableBalance,
  postConfirmApPayment,
  postConfirmArCollection,
  type ApPaymentCandidateItem,
  type ArCollectionCandidateItem,
} from '@/api/endpoints/reconciliation';
import { LedgerMonthClosedBanner } from '@/components/LedgerMonthClosedBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useActiveLedgerClosing } from '@/hooks/use-active-ledger-closing';
import { formatAmount, formatDate } from '@/lib/format';
import { alertLedgerMonthClosed } from '@/lib/ledger-edit-guard';
import { queryKeys } from '@/hooks/queries/keys';
import { colors, spacing } from '@/theme/design';

type SettlementKind =
  | 'AP_PAYMENT'
  | 'PREPAID'
  | 'AR_COLLECTION'
  | 'ADVANCE_RECEIVED';

type CandidateItem = ApPaymentCandidateItem | ArCollectionCandidateItem;

type Props = {
  rail: 'ap' | 'ar';
  screenTitle: string;
  settlementKind: SettlementKind;
  hint: string;
  emptyMessage: string;
  confirmAlertTitle: string;
  successMessage: string;
  showBalance?: boolean;
  balanceTitle?: string;
  /** rail=ar 일 때 잔액 API (기본: 매출채권) */
  arBalanceKind?: 'receivable' | 'advance';
};

function CandidateCard({
  item,
  confirmAlertTitle,
  onConfirm,
  loading,
  disabled,
  interactionBlocked,
}: {
  item: CandidateItem;
  confirmAlertTitle: string;
  onConfirm: () => void;
  loading: boolean;
  /** 마감 등 — 버튼 비활성 스타일 */
  disabled: boolean;
  /** 다른 건 처리 중 — 클릭만 막고 회색 처리는 하지 않음 */
  interactionBlocked: boolean;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.date}>{formatDate(item.paymentDate)}</Text>
      <Text style={styles.merchant}>{item.vendorTradeName}</Text>
      <Text style={styles.sub}>통장 적요: {item.merchantName}</Text>
      <Text style={styles.amount}>{formatAmount(item.amount)}원</Text>
      <Text style={styles.message}>{item.userMessage}</Text>
      <PrimaryButton
        title="맞아요"
        loading={loading}
        disabled={disabled || loading}
        onPress={() => {
          if (interactionBlocked) return;
          Alert.alert(confirmAlertTitle, item.userMessage, [
            { text: '취소', style: 'cancel' },
            { text: '맞아요', onPress: onConfirm },
          ]);
        }}
      />
    </View>
  );
}

export function ApSettlementCandidateScreen({
  rail,
  screenTitle,
  settlementKind,
  hint,
  emptyMessage,
  confirmAlertTitle,
  successMessage,
  showBalance = false,
  balanceTitle,
  arBalanceKind = 'receivable',
}: Props) {
  const queryClient = useQueryClient();
  const { year, month, monthLabel, isMonthClosed } = useActiveLedgerClosing();

  const candidatesQuery = useQuery({
    queryKey:
      rail === 'ap'
        ? queryKeys.apPaymentCandidates(year, month)
        : queryKeys.arCollectionCandidates(year, month),
    queryFn: () =>
      rail === 'ap'
        ? getApPaymentCandidates(year, month)
        : getArCollectionCandidates(year, month),
  });

  const balanceQuery = useQuery({
    queryKey:
      rail === 'ap'
        ? queryKeys.apPayableBalance()
        : arBalanceKind === 'advance'
          ? queryKeys.arAdvanceReceivedBalance()
          : queryKeys.arReceivableBalance(),
    queryFn: () => {
      if (rail === 'ap') return getApPayableBalance();
      return arBalanceKind === 'advance'
        ? getArAdvanceReceivedBalance()
        : getArReceivableBalance();
    },
    enabled: showBalance,
  });

  const confirmMutation = useMutation({
    mutationFn: (eventId: string) =>
      rail === 'ap'
        ? postConfirmApPayment(eventId)
        : postConfirmArCollection(eventId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['closing'] });
      void queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      void queryClient.invalidateQueries({
        queryKey:
          rail === 'ap'
            ? queryKeys.apPaymentCandidates(year, month)
            : queryKeys.arCollectionCandidates(year, month),
      });
      if (rail === 'ar' && arBalanceKind === 'advance') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.arAdvanceReceivedBalance(),
        });
      }
      if (rail === 'ar' && arBalanceKind === 'receivable') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.arReceivableBalance(),
        });
      }
      Alert.alert('확인 완료', successMessage);
    },
    onError: (e: Error) =>
      Alert.alert('처리할 수 없습니다', e.message || '확인에 실패했습니다.'),
  });

  const pendingEventId = confirmMutation.isPending
    ? confirmMutation.variables
    : undefined;

  const items =
    candidatesQuery.data?.items.filter(
      (item) => item.settlementKind === settlementKind,
    ) ?? [];
  const byVendor = balanceQuery.data?.byVendor ?? [];

  return (
    <>
      <Stack.Screen options={{ title: screenTitle }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.period}>{monthLabel}</Text>
        {isMonthClosed ? <LedgerMonthClosedBanner monthLabel={monthLabel} /> : null}
        <Text style={styles.hint}>{hint}</Text>

        {showBalance && byVendor.length > 0 ? (
          <View style={styles.balanceCard}>
            <Text style={styles.balanceTitle}>
              {balanceTitle ??
                (rail === 'ap' ? '아직 갚을 미지급금' : '아직 받을 매출채권')}
            </Text>
            {byVendor.map((row) => (
              <Text key={row.vendorId} style={styles.balanceLine}>
                {row.tradeName} {formatAmount(row.balance)}원
              </Text>
            ))}
          </View>
        ) : null}

        {candidatesQuery.isLoading ? (
          <ActivityIndicator style={styles.loader} color={colors.primary} />
        ) : items.length === 0 ? (
          <Text style={styles.empty}>{emptyMessage}</Text>
        ) : (
          items.map((item) => (
            <CandidateCard
              key={item.id}
              item={item}
              confirmAlertTitle={confirmAlertTitle}
              loading={pendingEventId === item.id}
              disabled={isMonthClosed}
              interactionBlocked={
                pendingEventId !== undefined && pendingEventId !== item.id
              }
              onConfirm={() => {
                if (isMonthClosed) {
                  alertLedgerMonthClosed(month);
                  return;
                }
                if (confirmMutation.isPending) return;
                confirmMutation.mutate(item.id);
              }}
            />
          ))
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.screen, paddingBottom: 40 },
  period: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 8 },
  hint: { fontSize: 14, color: colors.textSecondary, marginBottom: 16, lineHeight: 20 },
  balanceCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    ...{
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.02,
      shadowRadius: 10,
      elevation: 1,
    },
  },
  balanceTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 8,
    color: colors.text,
  },
  balanceLine: { fontSize: 14, color: colors.textSecondary, marginBottom: 4 },
  loader: { marginTop: 24 },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: 40, lineHeight: 20 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 10,
    elevation: 1,
  },
  date: { fontSize: 13, color: colors.textMuted },
  merchant: { fontSize: 16, fontWeight: '600', marginTop: 4, color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  amount: { fontSize: 18, fontWeight: '700', marginVertical: 8, color: colors.text },
  message: { fontSize: 13, color: colors.textSecondary, marginBottom: 10, lineHeight: 18 },
});
