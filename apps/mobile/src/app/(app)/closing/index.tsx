import { useQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getClosingExpenseByAccount,
  getClosingMonthlySummary,
  getClosingSalesByAccount,
} from '@/api/endpoints/closing';
import {
  getApPaymentCandidates,
  getArCollectionCandidates,
} from '@/api/endpoints/reconciliation';
import type { MonthDisplayStatus } from '@/api/types';
import { ExpenseAccountCard } from '@/components/ExpenseAccountCard';
import { LedgerMonthClosedBanner } from '@/components/LedgerMonthClosedBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { formatAmount } from '@/lib/format';
import {
  currentYearMonth,
  formatLedgerMonthLabel,
  formatMonthLabel,
} from '@/lib/month';
import { queryKeys } from '@/hooks/queries/keys';

function readinessLabel(
  displayStatus: MonthDisplayStatus | undefined,
): string {
  switch (displayStatus) {
    case 'MONTH_CLOSED':
      return '마감 완료';
    case 'CLOSABLE':
      return '마감 준비 완료';
    case 'NEED_ACTION':
      return '확인 필요';
    case 'BLOCKED':
      return '장부 점검 필요';
    default:
      return '이번 달 장부 확인 중';
  }
}

function readinessBadgeStyle(displayStatus: MonthDisplayStatus | undefined) {
  switch (displayStatus) {
    case 'MONTH_CLOSED':
    case 'CLOSABLE':
      return styles.badgeOk;
    case 'NEED_ACTION':
      return styles.badgeWarn;
    case 'BLOCKED':
      return styles.badgeBlock;
    default:
      return styles.badgeWarn;
  }
}

export default function ClosingMonthScreen() {
  const router = useRouter();
  const { year, month } = useMemo(() => currentYearMonth(), []);
  const monthLabel = formatMonthLabel(year, month);
  const ledgerMonthLabel = formatLedgerMonthLabel(month);
  const [monthTransactionsSheetOpen, setMonthTransactionsSheetOpen] =
    useState(false);

  const summaryQuery = useQuery({
    queryKey: queryKeys.closingSummary(year, month),
    queryFn: () => getClosingMonthlySummary(year, month),
  });

  const expenseQuery = useQuery({
    queryKey: queryKeys.closingExpense(year, month),
    queryFn: () => getClosingExpenseByAccount(year, month),
  });

  const salesQuery = useQuery({
    queryKey: queryKeys.closingSales(year, month),
    queryFn: () => getClosingSalesByAccount(year, month),
    enabled: summaryQuery.isSuccess,
  });

  const unpostedApPaymentCount =
    summaryQuery.data?.reconciliation?.unpostedApPaymentCandidateCount ??
    summaryQuery.data?.reconciliation?.unpostedApCandidateCount ??
    0;
  const unpostedPrepaidCount =
    summaryQuery.data?.reconciliation?.unpostedPrepaidCandidateCount ?? 0;
  const unpostedArCollectionCount =
    summaryQuery.data?.reconciliation?.unpostedArCollectionCandidateCount ??
    summaryQuery.data?.reconciliation?.unpostedArCandidateCount ??
    0;
  const unpostedArAdvanceCount =
    summaryQuery.data?.reconciliation?.unpostedAdvanceReceivedCandidateCount ??
    0;

  const apCandidatesQuery = useQuery({
    queryKey: queryKeys.apPaymentCandidates(year, month),
    queryFn: () => getApPaymentCandidates(year, month),
    enabled: summaryQuery.isSuccess,
  });

  const arCandidatesQuery = useQuery({
    queryKey: queryKeys.arCollectionCandidates(year, month),
    queryFn: () => getArCollectionCandidates(year, month),
    enabled: summaryQuery.isSuccess,
  });

  const summary = summaryQuery.data;
  const expense = expenseQuery.data;
  const isLoading =
    summaryQuery.isLoading || expenseQuery.isLoading || salesQuery.isLoading;
  const expenseAccounts = expense?.accounts ?? [];
  const salesAccounts = salesQuery.data?.accounts ?? [];
  const purchaseTotal =
    expense?.expenseTotal ??
    summary?.amountSummary.purchaseTotal ??
    summary?.amountSummary.expenseTotal ??
    0;
  const vatInputTotal =
    expense?.vatInputTotal ?? summary?.amountSummary.vatInputTotal ?? 0;
  const salesTotal =
    salesQuery.data?.salesTotal ?? summary?.amountSummary.salesTotal ?? 0;
  const vatOutputTotal =
    salesQuery.data?.vatOutputTotal ?? summary?.amountSummary.vatOutputTotal ?? 0;
  const displayStatus = summary?.displayStatus ?? summary?.readinessStatus;
  const accountingPendingTotal =
    (summary?.transactionCounts.userConfirmed ?? 0) +
    (summary?.transactionCounts.accountingProcessing ?? 0);

  const apCandidateItems = apCandidatesQuery.data?.items ?? [];
  const apPaymentCandidateCount = apCandidateItems.filter(
    (i) => i.settlementKind === 'AP_PAYMENT',
  ).length;
  const prepaidCandidateCount = apCandidateItems.filter(
    (i) => i.settlementKind === 'PREPAID',
  ).length;
  const showApPaymentBanner =
    (summary?.reconciliation?.apPayableBalance ?? 0) > 0 ||
    apPaymentCandidateCount > 0 ||
    unpostedApPaymentCount > 0;
  const showPrepaidBanner =
    prepaidCandidateCount > 0 || unpostedPrepaidCount > 0;

  const arCandidateItems = arCandidatesQuery.data?.items ?? [];
  const arCollectionCandidateCount = arCandidateItems.filter(
    (i) => i.settlementKind === 'AR_COLLECTION',
  ).length;
  const arAdvanceCandidateCount = arCandidateItems.filter(
    (i) => i.settlementKind === 'ADVANCE_RECEIVED',
  ).length;
  const showArCollectionBanner =
    (summary?.reconciliation?.arReceivableBalance ?? 0) > 0 ||
    arCollectionCandidateCount > 0 ||
    unpostedArCollectionCount > 0;
  const showArAdvanceBanner =
    arAdvanceCandidateCount > 0 || unpostedArAdvanceCount > 0;

  return (
    <>
      <Stack.Screen options={{ title: ledgerMonthLabel }} />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.period}>{ledgerMonthLabel} · 마감 준비</Text>

        {isLoading ? (
          <ActivityIndicator style={styles.loader} />
        ) : summary ? (
          <>
            <View style={[styles.badge, readinessBadgeStyle(displayStatus)]}>
              <Text style={styles.badgeText}>
                {readinessLabel(displayStatus)}
              </Text>
            </View>

            {summary.isMonthClosed ? (
              <>
                <LedgerMonthClosedBanner monthLabel={monthLabel} />
                {summary.closedAt ? (
                  <Text style={styles.closedHint}>
                    월 장부 마감일:{' '}
                    {new Date(summary.closedAt).toLocaleDateString('ko-KR')}
                  </Text>
                ) : null}
              </>
            ) : null}

            {summary.reconciliation?.status === 'BLOCKED' ? (
              <View style={styles.reconBlockBanner}>
                <Text style={styles.reconBlockTitle}>카드값 정리 점검 필요</Text>
                <Text style={styles.reconBlockText}>
                  {summary.reconciliation.message ??
                    '전문가 확인이 필요한 카드값 정리 항목이 있어요.'}
                </Text>
                {summary.reconciliation.strictMode ? (
                  <Text style={styles.reconBlockHint}>
                    엄격 점검 모드 — 정리가 완료되기 전에는 이번 달 마감을 할 수
                    없습니다.
                  </Text>
                ) : null}
              </View>
            ) : null}

            {showApPaymentBanner ? (
              <View style={styles.reconBanner}>
                <Text style={styles.reconTitle}>미지급금 지급 정리</Text>
                <Text style={styles.reconText}>
                  세금계산서로 잡힌 미지급금{' '}
                  {formatAmount(summary.reconciliation?.apPayableBalance ?? 0)}
                  원
                  {apPaymentCandidateCount > 0
                    ? ` · 확인할 지급 ${apPaymentCandidateCount}건`
                    : ''}
                  {' '}
                  — 통장 지급과 맞춰 주세요.
                </Text>
                <PrimaryButton
                  title="미지급금 지급 확인"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/closing/ap-payment',
                      params: { year: String(year), month: String(month) },
                    })
                  }
                />
              </View>
            ) : null}

            {showArCollectionBanner ? (
              <View style={styles.reconBanner}>
                <Text style={styles.reconTitle}>매출대금 수금 정리</Text>
                <Text style={styles.reconText}>
                  매출 세금계산서로 잡힌 매출채권{' '}
                  {formatAmount(summary.reconciliation?.arReceivableBalance ?? 0)}
                  원
                  {arCollectionCandidateCount > 0
                    ? ` · 확인할 입금 ${arCollectionCandidateCount}건`
                    : ''}{' '}
                  — 통장 입금과 맞춰 주세요.
                </Text>
                <PrimaryButton
                  title="매출대금 수금 확인"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/closing/ar-collection',
                      params: { year: String(year), month: String(month) },
                    })
                  }
                />
              </View>
            ) : null}

            {showArAdvanceBanner ? (
              <View style={[styles.reconBanner, styles.prepaidBanner]}>
                <Text style={styles.reconTitle}>선수금 정리</Text>
                <Text style={styles.reconText}>
                  매출채권보다 먼저 들어온 입금{' '}
                  {arAdvanceCandidateCount > 0
                    ? arAdvanceCandidateCount
                    : unpostedArAdvanceCount}
                  건 — 선수금으로 확인해 주세요.
                </Text>
                <PrimaryButton
                  title="선수금 확인"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/closing/ar-advance',
                      params: { year: String(year), month: String(month) },
                    })
                  }
                />
              </View>
            ) : null}

            {showPrepaidBanner ? (
              <View style={[styles.reconBanner, styles.prepaidBanner]}>
                <Text style={styles.reconTitle}>선지급 정리</Text>
                <Text style={styles.reconText}>
                  미지급금보다 먼저 나간 출금{' '}
                  {prepaidCandidateCount > 0
                    ? prepaidCandidateCount
                    : unpostedPrepaidCount}
                  건 — 선지급으로 확인해 주세요.
                </Text>
                <PrimaryButton
                  title="선지급 확인"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/closing/ap-prepaid',
                      params: { year: String(year), month: String(month) },
                    })
                  }
                />
              </View>
            ) : null}

            {summary.reconciliation?.status === 'ATTENTION' &&
            ((summary.reconciliation.unpostedCandidateCount ?? 0) > 0 ||
              (summary.reconciliation.allocationIncompleteCount ?? 0) > 0 ||
              (summary.reconciliation.allocationMismatchCount ?? 0) > 0) ? (
              <View style={styles.reconBanner}>
                <Text style={styles.reconTitle}>카드값 납부 정리 필요</Text>
                <Text style={styles.reconText}>
                  {summary.reconciliation.message ??
                    '통장에서 나간 카드값을 확인해 주세요.'}
                </Text>
                <PrimaryButton
                  title="카드값 납부 확인"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/closing/card-settlement',
                      params: { year: String(year), month: String(month) },
                    })
                  }
                />
              </View>
            ) : null}

            {(summary.reconciliation?.misclassifiedBankExpenseCount ?? 0) > 0 ? (
              <View style={styles.misclassifiedBanner}>
                <Text style={styles.misclassifiedTitle}>
                  통장 카드대금 오분류{' '}
                  {summary.reconciliation?.misclassifiedBankExpenseCount}건
                </Text>
                <Text style={styles.misclassifiedText}>
                  카드대금이 비용으로 처리된 건이 있어요. 카드값 납부 흐름으로
                  되돌릴 수 있습니다.
                </Text>
                <PrimaryButton
                  title="오분류 수리 보기"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/closing/misclassified-repair',
                      params: { year: String(year), month: String(month) },
                    })
                  }
                />
              </View>
            ) : null}

            {(summary.reconciliation?.cardPayableByCard?.length ?? 0) > 0 ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>아직 갚을 카드값</Text>
                {summary.reconciliation!.cardPayableByCard.map((row) => (
                  <Text
                    key={row.paymentCardId || row.subAccountTitle}
                    style={styles.cardLine}
                  >
                    {row.issuerName} {formatAmount(row.balance)}원
                  </Text>
                ))}
                <Text style={styles.cardMuted}>
                  카드 사용 후 아직 통장에서 나가지 않은 금액입니다.
                </Text>
              </View>
            ) : (summary.reconciliation?.cardPayableBalance ?? 0) > 0 ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>아직 갚을 카드값</Text>
                <Text style={styles.cardLine}>
                  합계 {formatAmount(summary.reconciliation!.cardPayableBalance)}원
                </Text>
                <Text style={styles.cardMuted}>
                  카드 사용 후 아직 통장에서 나가지 않은 금액입니다.
                </Text>
              </View>
            ) : null}

            <View style={styles.countRow}>
              <View style={styles.countBox}>
                <Text style={styles.countNum}>
                  {summary.transactionCounts.needReview}
                </Text>
                <Text style={styles.countLabel}>확인 필요</Text>
              </View>
              <View style={styles.countBox}>
                <Text style={styles.countNum}>{accountingPendingTotal}</Text>
                <Text style={styles.countLabel}>회계 확정 대기</Text>
              </View>
              <View style={styles.countBox}>
                <Text style={styles.countNum}>
                  {summary.transactionCounts.accountingConfirmed}
                </Text>
                <Text style={styles.countLabel}>처리 완료</Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>이번 달 장부 요약</Text>
              <Text style={styles.cardLine}>
                매출 합계 {formatAmount(salesTotal)}원
              </Text>
              {vatOutputTotal > 0 ? (
                <Text style={styles.cardLine}>
                  매출세액(부가세) {formatAmount(vatOutputTotal)}원
                </Text>
              ) : null}
              <Text style={[styles.cardLine, styles.summaryDivider]}>
                매입 합계 {formatAmount(purchaseTotal)}원
              </Text>
              {vatInputTotal > 0 ? (
                <Text style={styles.cardLine}>
                  매입세액(부가세) {formatAmount(vatInputTotal)}원
                </Text>
              ) : null}
              <Text style={styles.cardMuted}>
                회계 처리 완료된 거래 기준입니다.
              </Text>
            </View>

            {salesAccounts.length > 0 ? (
              <View style={styles.expenseSection}>
                <Text style={styles.cardTitle}>매출 계정별</Text>
                {salesAccounts.map((row) => (
                  <ExpenseAccountCard
                    key={row.accountTitle}
                    displayName={row.displayName}
                    amount={row.amount}
                    subCount={row.subAccounts.length}
                    onPress={() =>
                      router.push({
                        pathname: '/(app)/closing/sales-account',
                        params: {
                          year: String(year),
                          month: String(month),
                          accountTitle: row.accountTitle,
                        },
                      })
                    }
                  />
                ))}
              </View>
            ) : null}

            {expenseAccounts.length > 0 ? (
              <View style={styles.expenseSection}>
                <Text style={styles.cardTitle}>매입 계정별</Text>
                {expenseAccounts.map((row) => (
                  <ExpenseAccountCard
                    key={row.accountTitle}
                    displayName={row.displayName}
                    amount={row.amount}
                    subCount={row.subAccounts.length}
                    onPress={() =>
                      router.push({
                        pathname: '/(app)/closing/account',
                        params: {
                          year: String(year),
                          month: String(month),
                          accountTitle: row.accountTitle,
                        },
                      })
                    }
                  />
                ))}
              </View>
            ) : null}

            {!summary.isMonthClosed && (summary.reasons ?? []).length > 0 ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>마감 불가·확인 사유</Text>
                {(summary.reasons ?? []).map((r) => (
                  <Text key={r.code} style={styles.reasonLine}>
                    · {r.message}
                  </Text>
                ))}
              </View>
            ) : null}

            <PrimaryButton
              title="이번 달 거래 보기"
              onPress={() => setMonthTransactionsSheetOpen(true)}
            />

            <Modal
              visible={monthTransactionsSheetOpen}
              transparent
              animationType="slide"
              onRequestClose={() => setMonthTransactionsSheetOpen(false)}
            >
              <Pressable
                style={styles.sheetBackdrop}
                onPress={() => setMonthTransactionsSheetOpen(false)}
              >
                <Pressable style={styles.sheetPanel} onPress={(e) => e.stopPropagation()}>
                  <Text style={styles.sheetTitle}>이번 달 거래 보기</Text>
                  <Text style={styles.sheetHint}>
                    {monthLabel} — 매입·매출 중 어디로 갈지 선택하세요.
                  </Text>
                  <Pressable
                    style={styles.sheetOption}
                    onPress={() => {
                      setMonthTransactionsSheetOpen(false);
                      router.push({
                        pathname: '/(app)/transactions',
                        params: { year: String(year), month: String(month) },
                      });
                    }}
                  >
                    <Text style={styles.sheetOptionTitle}>매입 거래</Text>
                    <Text style={styles.sheetOptionDesc}>
                      비용·세금계산서(매입) 검토 목록
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.sheetOption}
                    onPress={() => {
                      setMonthTransactionsSheetOpen(false);
                      router.push('/(app)/sales-review');
                    }}
                  >
                    <Text style={styles.sheetOptionTitle}>매출 거래</Text>
                    <Text style={styles.sheetOptionDesc}>
                      매출 세금계산서 검토 목록
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.sheetCancel}
                    onPress={() => setMonthTransactionsSheetOpen(false)}
                  >
                    <Text style={styles.sheetCancelText}>닫기</Text>
                  </Pressable>
                </Pressable>
              </Pressable>
            </Modal>

            {!summary.isMonthClosed &&
            summary.readinessStatus === 'CLOSABLE' ? (
              <Text style={styles.calendarHint}>
                마감 준비가 끝났습니다. 홈 화면 하단에서 {month}월 마감을 진행해
                주세요.
              </Text>
            ) : null}
          </>
        ) : (
          <Text style={styles.error}>이번 달 요약을 불러오지 못했습니다.</Text>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 20, paddingBottom: 40 },
  period: { fontSize: 15, color: '#64748b', marginBottom: 12 },
  loader: { marginVertical: 24 },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 8,
  },
  badgeOk: { backgroundColor: '#dcfce7' },
  badgeWarn: { backgroundColor: '#fef9c3' },
  badgeBlock: { backgroundColor: '#fee2e2' },
  badgeText: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  closedHint: { fontSize: 13, color: '#64748b', marginBottom: 12 },
  reconBanner: {
    backgroundColor: '#eff6ff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  prepaidBanner: {
    backgroundColor: '#f0fdf4',
    borderColor: '#bbf7d0',
  },
  reconTitle: { fontSize: 15, fontWeight: '700', color: '#1e40af', marginBottom: 6 },
  reconText: { fontSize: 13, color: '#334155', marginBottom: 12, lineHeight: 20 },
  reconBlockBanner: {
    backgroundColor: '#fef2f2',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  reconBlockTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#991b1b',
    marginBottom: 6,
  },
  reconBlockText: { fontSize: 13, color: '#7f1d1d', marginBottom: 8, lineHeight: 20 },
  reconBlockHint: { fontSize: 12, color: '#b91c1c', lineHeight: 18 },
  misclassifiedBanner: {
    backgroundColor: '#fff7ed',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#fed7aa',
  },
  misclassifiedTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#9a3412',
    marginBottom: 6,
  },
  misclassifiedText: { fontSize: 13, color: '#7c2d12', marginBottom: 12, lineHeight: 20 },
  countRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  countBox: {
    flex: 1,
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
  },
  countNum: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  countLabel: { fontSize: 12, color: '#64748b', marginTop: 4 },
  card: {
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  expenseSection: { marginBottom: 12 },
  cardTitle: { fontSize: 14, fontWeight: '700', marginBottom: 8, color: '#0f172a' },
  cardLine: { fontSize: 14, color: '#334155', marginBottom: 4 },
  summaryDivider: { marginTop: 8 },
  cardMuted: { fontSize: 13, color: '#64748b' },
  reasonLine: { fontSize: 14, color: '#b45309', marginBottom: 4 },
  calendarHint: {
    fontSize: 13,
    color: '#64748b',
    marginBottom: 12,
    lineHeight: 20,
  },
  error: { color: '#dc2626', marginBottom: 16 },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheetPanel: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 4,
  },
  sheetHint: {
    fontSize: 13,
    color: '#64748b',
    marginBottom: 16,
  },
  sheetOption: {
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  sheetOptionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0f172a',
  },
  sheetOptionDesc: {
    fontSize: 13,
    color: '#64748b',
    marginTop: 4,
  },
  sheetCancel: {
    marginTop: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  sheetCancelText: {
    fontSize: 15,
    color: '#64748b',
    fontWeight: '600',
  },
});
