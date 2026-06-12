import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getClosingSalesAccountDetail } from '@/api/endpoints/closing';
import { formatAmount } from '@/lib/format';
import { formatMonthLabel, parseYearMonthParams } from '@/lib/month';
import { queryKeys } from '@/hooks/queries/keys';

export default function SalesAccountDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    year?: string;
    month?: string;
    accountTitle?: string;
  }>();
  const { year, month } = parseYearMonthParams(params.year, params.month);
  const accountTitle = params.accountTitle ?? '';

  const detailQuery = useQuery({
    queryKey: queryKeys.closingSalesAccount(year, month, accountTitle),
    queryFn: () =>
      getClosingSalesAccountDetail(year, month, accountTitle),
    enabled: !!accountTitle,
  });

  const account = detailQuery.data?.account;
  const monthLabel = formatMonthLabel(year, month);

  return (
    <>
      <Stack.Screen
        options={{
          title: account?.displayName ?? '매출 계정',
        }}
      />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.period}>{monthLabel} · 매출 내역</Text>

        {detailQuery.isLoading ? (
          <ActivityIndicator style={styles.loader} />
        ) : !account ? (
          <Text style={styles.empty}>이번 달 해당 매출 계정 내역이 없습니다.</Text>
        ) : (
          <>
            <View style={styles.totalBox}>
              <Text style={styles.totalLabel}>합계</Text>
              <Text style={styles.totalAmount}>
                {formatAmount(account.amount)}원
              </Text>
            </View>

            <Text style={styles.sectionTitle}>항목별</Text>
            {account.subAccounts.map((sub) => (
              <Pressable
                key={`${sub.subAccountTitle ?? 'none'}-${sub.displayName}`}
                style={styles.subRow}
                onPress={() => {
                  const isNone =
                    sub.subAccountTitle == null ||
                    sub.subAccountTitle.trim() === '';
                  router.push({
                    pathname: '/(app)/closing/sales-transactions',
                    params: {
                      year: String(year),
                      month: String(month),
                      accountTitle,
                      subAccountTitle: isNone ? '__NONE__' : sub.subAccountTitle,
                      label: sub.displayName,
                    },
                  });
                }}
              >
                <Text style={styles.subName}>{sub.displayName}</Text>
                <Text style={styles.subAmount}>
                  {formatAmount(sub.amount)}원
                </Text>
              </Pressable>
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
  period: { fontSize: 14, color: '#64748b', marginBottom: 16 },
  loader: { marginTop: 24 },
  empty: { color: '#94a3b8', textAlign: 'center', marginTop: 40 },
  totalBox: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  totalLabel: { fontSize: 13, color: '#64748b' },
  totalAmount: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0f172a',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 8,
  },
  subRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 8,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  subName: { fontSize: 15, color: '#0f172a', flex: 1 },
  subAmount: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
});
