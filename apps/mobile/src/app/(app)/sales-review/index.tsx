import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getSalesReviewList } from '@/api/endpoints/transactions';
import type { ReviewListItem } from '@/api/types';
import { ReviewBadge } from '@/components/ReviewBadge';
import {
  formatClassificationSummary,
  shouldShowAccountClassification,
} from '@/lib/classificationDisplay';
import { formatAmount, formatDate } from '@/lib/format';
import { currentYearMonth, formatMonthLabel } from '@/lib/month';
import { queryKeys } from '@/hooks/queries/keys';
import { colors, spacing } from '@/theme/design';

export default function SalesReviewListScreen() {
  const router = useRouter();
  const { year, month } = useMemo(() => currentYearMonth(), []);
  const monthLabel = formatMonthLabel(year, month);

  const listQuery = useInfiniteQuery({
    queryKey: queryKeys.salesReviewList({ year, month }),
    queryFn: ({ pageParam }) =>
      getSalesReviewList({ year, month, page: pageParam, pageSize: 50 }),
    initialPageParam: 1,
    getNextPageParam: (last) => {
      const { page, totalPages } = last.meta;
      return page < totalPages ? page + 1 : undefined;
    },
  });

  const meta = listQuery.data?.pages[0]?.meta;
  const items = listQuery.data?.pages.flatMap((p) => p.items) ?? [];

  function renderItem(item: ReviewListItem) {
    const summary = shouldShowAccountClassification(item.reviewBadge)
      ? formatClassificationSummary(
          item.accountLine,
          item.classificationVatStatus ?? item.vatStatus,
        )
      : null;

    return (
      <Pressable
        style={styles.card}
        onPress={() =>
          router.push({
            pathname: '/sales-review/[id]',
            params: { id: item.id },
          })
        }
      >
        <View style={styles.cardTop}>
          <Text style={styles.date}>{formatDate(item.transactionDate)}</Text>
          <ReviewBadge kind={item.reviewBadge} />
        </View>
        <Text style={styles.merchant}>{item.merchantName ?? '(거래처 없음)'}</Text>
        <Text style={styles.amount}>{formatAmount(item.amount)}원</Text>
        {summary ? <Text style={styles.classification}>{summary}</Text> : null}
      </Pressable>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: `${monthLabel} 매출 세금계산서 검토` }} />
      <View style={styles.container}>
        <Text style={styles.hint}>
          매출 세금계산서는 비용 거래 검토와 별도로 확인합니다. 직접매출 여부를
          선택한 뒤 회계 확정해 주세요.
        </Text>
        <Text style={styles.summary}>
          확인 필요 {meta?.needsConfirmationCount ?? 0}건 · 처리 완료{' '}
          {meta?.accountingCompletedCount ?? 0}건
        </Text>
        {listQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />
        ) : items.length === 0 ? (
          <Text style={styles.empty}>이번 달 확인할 매출 세금계산서가 없습니다.</Text>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => renderItem(item)}
            onEndReached={() => {
              if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) {
                listQuery.fetchNextPage();
              }
            }}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: spacing.screen },
  hint: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginBottom: 12 },
  summary: { fontSize: 14, color: colors.text, marginBottom: 16 },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: 40 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  date: { fontSize: 13, color: colors.textMuted },
  merchant: { fontSize: 16, fontWeight: '600', color: colors.text },
  amount: { fontSize: 18, fontWeight: '700', marginTop: 6, color: colors.text },
  classification: { fontSize: 13, color: colors.textSecondary, marginTop: 6 },
});
