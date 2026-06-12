import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getReviewList } from '@/api/endpoints/transactions';
import type { ReviewListItem } from '@/api/types';
import { ReviewBadge } from '@/components/ReviewBadge';
import {
  formatClassificationSummary,
  shouldShowAccountClassification,
} from '@/lib/classificationDisplay';
import { formatAmount, formatDate } from '@/lib/format';
import { formatMonthLabel, parseYearMonthParams } from '@/lib/month';
import { queryKeys } from '@/hooks/queries/keys';

type ListRow =
  | { type: 'summary'; key: string }
  | { type: 'section'; key: string; title: string }
  | { type: 'item'; key: string; item: ReviewListItem };

export default function ReviewListScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    year?: string;
    month?: string;
    accountTitle?: string;
    subAccountTitle?: string;
    label?: string;
  }>();
  const { year, month } = useMemo(
    () => parseYearMonthParams(params.year, params.month),
    [params.year, params.month],
  );
  const monthLabel = formatMonthLabel(year, month);
  const accountTitle = params.accountTitle ?? undefined;
  const subAccountTitle = params.subAccountTitle ?? undefined;
  const label = params.label ?? undefined;

  const listQuery = useInfiniteQuery({
    queryKey: queryKeys.reviewList({ year, month, accountTitle, subAccountTitle }),
    queryFn: ({ pageParam }) =>
      getReviewList({
        year,
        month,
        accountTitle,
        subAccountTitle,
        page: pageParam,
        pageSize: 50,
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => {
      const { page, totalPages } = last.meta;
      return page < totalPages ? page + 1 : undefined;
    },
  });

  const meta = listQuery.data?.pages[0]?.meta;
  const items = listQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const accountingPendingTotal =
    (meta?.accountingPendingCount ?? 0) +
    (meta?.accountingProcessingCount ?? 0);

  const rows = useMemo((): ListRow[] => {
    const out: ListRow[] = [{ type: 'summary', key: 'summary' }];

    let lastSection: 'action' | 'done' | null = null;
    for (const item of items) {
      const section: 'action' | 'done' =
        item.reviewBadge === 'NEEDS_CONFIRMATION' ||
        item.reviewBadge === 'ACCOUNTING_PENDING'
          ? 'action'
          : 'done';

      if (section !== lastSection) {
        out.push({
          type: 'section',
          key: `section-${section}`,
          title:
            section === 'action'
              ? '확인 필요 (먼저 처리)'
              : '처리 완료 (선택 확인)',
        });
        lastSection = section;
      }

      out.push({ type: 'item', key: item.id, item });
    }

    return out;
  }, [items]);

  function renderRow({ row }: { row: ListRow }) {
    if (row.type === 'summary') {
      const title = label ? `${monthLabel} ${label} 거래` : `${monthLabel} 거래`;
      return (
        <View style={styles.summary}>
          <Text style={styles.monthTitle}>{title}</Text>
          <Text style={styles.summaryText}>
            이번 달 확인 필요 {meta?.needsConfirmationCount ?? 0}건 · 처리 완료{' '}
            {meta?.accountingCompletedCount ?? 0}건
            {accountingPendingTotal > 0
              ? ` · 회계 확정 대기 ${accountingPendingTotal}건`
              : ''}
          </Text>
          <Text style={styles.summaryHint}>
            위에서부터 확인·확정하세요. 아래는 자동 처리된 거래입니다.
          </Text>
        </View>
      );
    }

    if (row.type === 'section') {
      return <Text style={styles.sectionHeader}>{row.title}</Text>;
    }

    const item = row.item;
    const isCompleted = item.reviewBadge === 'ACCOUNTING_COMPLETED';
    const summary = shouldShowAccountClassification(item.reviewBadge)
      ? formatClassificationSummary(
          item.accountLine,
          item.classificationVatStatus ?? item.vatStatus,
        )
      : null;

    return (
      <Pressable
        style={[styles.card, isCompleted && styles.cardCompleted]}
        onPress={() =>
          router.push({
            pathname: '/transactions/[id]',
            params: { id: item.id },
          })
        }
      >
        <View style={styles.cardTop}>
          <Text style={styles.date}>{formatDate(item.transactionDate)}</Text>
          <ReviewBadge kind={item.reviewBadge} />
        </View>
        <Text style={styles.merchant}>{item.merchantName ?? '(가맹점 없음)'}</Text>
        <Text style={styles.amount}>{formatAmount(item.amount)}원</Text>
        {summary ? (
          <Text style={styles.classification}>{summary}</Text>
        ) : null}
      </Pressable>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: label ? `${monthLabel} ${label} 거래` : `${monthLabel} 거래 검토`,
        }}
      />
      <View style={styles.container}>
        {listQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 24 }} />
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(row) => row.key}
            renderItem={({ item: row }) => renderRow({ row })}
            onEndReached={() => {
              if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) {
                listQuery.fetchNextPage();
              }
            }}
            onEndReachedThreshold={0.3}
            ListFooterComponent={
              listQuery.isFetchingNextPage ? (
                <ActivityIndicator style={{ margin: 16 }} />
              ) : null
            }
            ListEmptyComponent={
              <Text style={styles.empty}>
                {monthLabel}에 표시할 거래가 없습니다.
              </Text>
            }
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  summary: {
    backgroundColor: '#fff',
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 4,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  monthTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 6 },
  summaryText: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  summaryHint: { fontSize: 12, color: '#64748b', marginTop: 4 },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
  },
  card: {
    backgroundColor: '#fff',
    marginHorizontal: 12,
    marginVertical: 6,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardCompleted: {
    backgroundColor: '#f8fafc',
    borderColor: '#e2e8f0',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  date: { fontSize: 13, color: '#64748b' },
  merchant: { fontSize: 16, fontWeight: '600' },
  amount: { fontSize: 15, marginTop: 4 },
  classification: { fontSize: 13, color: '#334155', marginTop: 6, fontWeight: '500' },
  empty: { textAlign: 'center', marginTop: 40, color: '#94a3b8' },
});
