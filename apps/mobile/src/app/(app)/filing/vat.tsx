import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from '@react-navigation/native';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ApiError } from '@/api/client';
import {
  getVatFilingCurrent,
  getVatFilingSummary,
  postVatDuplicateResolve,
  postVatFilingFiled,
  postVatFilingPrepare,
  postVatFilingSmokeReset,
  postVatOmissionCheck,
  postVatPaperInvoice,
  type VatFilingSummaryData,
  type VatSummaryBucket,
} from '@/api/endpoints/vat';
import { VatFiledNoticeCard } from '@/components/filing/VatFiledNoticeCard';
import { VatHometaxReadyCard } from '@/components/filing/VatHometaxReadyCard';
import { VatOtherSalesCard } from '@/components/filing/VatOtherSalesCard';
import { VatProvisionalNoticeCard } from '@/components/filing/VatProvisionalNoticeCard';
import { VatProvisionalAssessmentCard } from '@/components/filing/VatProvisionalAssessmentCard';
import {
  VatPaperInvoiceModal,
  type VatPaperInvoiceFormValues,
} from '@/components/filing/VatPaperInvoiceModal';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { formatIsoDateLabel } from '@/lib/date-input';
import { formatAmount } from '@/lib/format';
import { colors, spacing } from '@/theme/design';

const DEV_TOOLS = process.env.EXPO_PUBLIC_DEV_TOOLS === 'true';

function BucketDrillDown({ bucket }: { bucket: VatSummaryBucket }) {
  const [open, setOpen] = useState(false);
  if (bucket.transactionCount === 0) {
    return null;
  }

  return (
    <SurfaceCard style={styles.bucketCard}>
      <Text style={styles.bucketTitle}>
        ({bucket.code}) {bucket.label}
      </Text>
      <Text style={styles.bucketMeta}>{bucket.basisLabel}</Text>
      <Text style={styles.bucketAmount}>
        세액 {formatAmount(Number(bucket.vatAmount))}원
        {bucket.supplyAmount !== '0'
          ? ` · 공급가 ${formatAmount(Number(bucket.supplyAmount))}원`
          : ''}
      </Text>
      <PrimaryButton
        title={open ? '거래 접기' : `거래 ${bucket.transactionCount}건 보기`}
        variant="secondary"
        onPress={() => setOpen((v) => !v)}
      />
      {open
        ? bucket.transactions.map((tx) => (
            <View key={tx.id} style={styles.txRow}>
              <Text style={styles.txMerchant}>{tx.merchantName}</Text>
              <Text style={styles.txMeta}>
                {tx.transactionDate} · 세액 {formatAmount(Number(tx.vatAmount))}
                원
              </Text>
            </View>
          ))
        : null}
    </SurfaceCard>
  );
}

export default function VatFilingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const prepareAttemptedRef = useRef(false);
  const userActionGenRef = useRef(0);
  const [paperModalOpen, setPaperModalOpen] = useState(false);

  const currentQuery = useQuery({
    queryKey: queryKeys.vatFilingCurrent(),
    queryFn: getVatFilingCurrent,
  });

  const filingId = currentQuery.data?.filing.id;
  const filingStatus = currentQuery.data?.filing.status;
  const eligibility = currentQuery.data?.eligibility;

  const summaryQuery = useQuery({
    queryKey: queryKeys.vatFilingSummary(filingId ?? ''),
    queryFn: () => getVatFilingSummary(filingId!),
    enabled: Boolean(filingId),
  });

  const prepareMutation = useMutation({
    mutationFn: () => postVatFilingPrepare(filingId!),
    onSuccess: async () => {
      await invalidateVat();
    },
  });

  const smokeResetMutation = useMutation({
    mutationFn: () => postVatFilingSmokeReset(filingId!),
    onSuccess: async () => {
      prepareAttemptedRef.current = false;
      await invalidateVat();
      Alert.alert(
        '스모크 리셋',
        '신고 완료 상태가 해제되었습니다. 집계·신고 플로우를 다시 진행해 주세요.',
      );
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? error.message
          : '스모크 리셋에 실패했습니다.';
      Alert.alert('리셋 실패', message);
    },
  });

  const markFiledMutation = useMutation({
    mutationFn: () => postVatFilingFiled(filingId!),
    onMutate: () => ({ actionGen: userActionGenRef.current }),
    onSuccess: async (_data, _vars, ctx) => {
      await invalidateVat();
      if (!ctx || ctx.actionGen !== userActionGenRef.current) {
        return;
      }
      Alert.alert(
        '신고 완료',
        '부가세 신고가 완료 처리되었습니다. 홈에서 확인할 수 있습니다.',
        [{ text: '확인', onPress: () => router.replace('/(app)/home') }],
      );
    },
  });

  const resolveDuplicateMutation = useMutation({
    mutationFn: (input: {
      apTransactionId: string;
      cardTransactionId: string;
    }) =>
      postVatDuplicateResolve(filingId!, {
        ...input,
        action: 'KEEP_AP_EXCLUDE_CARD',
      }),
    onSuccess: async () => {
      await invalidateVat();
    },
  });

  const omissionCheckMutation = useMutation({
    mutationFn: () => postVatOmissionCheck(filingId!),
    onSuccess: async () => {
      await invalidateVat();
    },
  });

  const paperInvoiceMutation = useMutation({
    mutationFn: (values: VatPaperInvoiceFormValues) => {
      if (!filingId) {
        throw new ApiError({
          code: 'VALIDATION_ERROR',
          message: '신고 정보를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.',
        });
      }
      return postVatPaperInvoice(filingId, {
        direction: values.direction,
        transactionDate: values.transactionDate,
        merchantName: values.merchantName,
        businessNumber: values.businessNumber,
        supplyAmount: Number(values.supplyAmount),
        vatAmount: Number(values.vatAmount),
      });
    },
    onSuccess: (_data, values) => {
      setPaperModalOpen(false);
      const kindLabel = values.direction === 'SALES' ? '매출' : '매입';
      Alert.alert(
        '반영 완료',
        `${kindLabel} 종이계산서가 추가되었고 신고값이 다시 집계되었습니다.\n다른 누락 건이 있으면 「종이계산서 추가」를, 없으면 「누락 없어요」를 눌러 주세요.`,
        [{ text: '확인', onPress: () => void invalidateVat() }],
        { onDismiss: () => void invalidateVat() },
      );
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? error.message
          : '종이계산서 추가에 실패했습니다.';
      Alert.alert('추가 실패', message);
    },
  });

  async function invalidateVat() {
    await queryClient.invalidateQueries({
      queryKey: queryKeys.vatFilingCurrent(),
    });
    if (filingId) {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.vatFilingSummary(filingId),
      });
    }
  }

  function applyVatSummary(summary: VatFilingSummaryData) {
    if (filingId) {
      queryClient.setQueryData(queryKeys.vatFilingSummary(filingId), summary);
    }
    queryClient.setQueryData(
      queryKeys.vatFilingCurrent(),
      (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          filing: {
            ...prev.filing,
            status: summary.filing.status,
            amounts: summary.filing.amounts,
            preparedAt: summary.filing.preparedAt,
            omissionCheckCompletedAt: summary.filing.omissionCheckCompletedAt,
            confirmedAt: summary.filing.confirmedAt,
          },
          eligibility: summary.eligibility,
        };
      },
    );
  }

  useFocusEffect(
    useCallback(() => {
      prepareAttemptedRef.current = false;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.vatFilingCurrent(),
      });
    }, [queryClient]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!filingId || !eligibility) return;
      if (eligibility.status === 'PROVISIONAL_ASSESSMENT_ONLY') return;
      if (filingStatus === 'READY_TO_FILE' || filingStatus === 'FILED') return;
      if (prepareAttemptedRef.current || prepareMutation.isPending) return;
      if (eligibility.status !== 'SELF_SERVE_AVAILABLE') return;
      prepareAttemptedRef.current = true;
      prepareMutation.mutate();
    }, [
      filingId,
      eligibility?.status,
      filingStatus,
      prepareMutation.isPending,
    ]),
  );

  const summary: VatFilingSummaryData | undefined = summaryQuery.data;

  const isReady = filingStatus === 'READY_TO_FILE' || summary?.filing.status === 'READY_TO_FILE';
  const isFiled = filingStatus === 'FILED' || summary?.filing.status === 'FILED';
  const isReviewing =
    (filingStatus === 'REVIEWING' || summary?.filing.status === 'REVIEWING') &&
    !isReady &&
    !isFiled;
  const isProvisionalOnly =
    eligibility?.status === 'PROVISIONAL_ASSESSMENT_ONLY' ||
    summary?.provisionalAssessmentOnly;
  const isFinalFiling =
    summary?.filing.kind === 'FINAL_H1' ||
    summary?.filing.kind === 'FINAL_H2' ||
    currentQuery.data?.filing.kind === 'FINAL_H1' ||
    currentQuery.data?.filing.kind === 'FINAL_H2';
  const preparedForFinal =
    Boolean(filingId) &&
    isFinalFiling &&
    !isProvisionalOnly &&
    !isFiled &&
    Boolean(summary?.filing.preparedAt ?? currentQuery.data?.filing.preparedAt);
  const omissionDone = Boolean(
    summary?.filing.omissionCheckCompletedAt ??
      currentQuery.data?.filing.omissionCheckCompletedAt,
  );
  const showProvisionalAssessmentInput = preparedForFinal;
  /** (4) 기타매출 — prepare 후 입력 가능. 누락 확인과 별개 (확정은 누락·마감 게이트) */
  const showManualSalesAdjustments = preparedForFinal;
  const omissionPending =
    isReviewing &&
    !isFiled &&
    Boolean(summary) &&
    !isProvisionalOnly &&
    !summary?.needsReprepare &&
    (summary?.duplicates.pendingBlockingCount ?? 0) === 0 &&
    !omissionDone;
  const canCompleteOmission =
    eligibility?.status === 'SELF_SERVE_AVAILABLE';
  const provisionalGuide =
    eligibility?.provisionalAssessment ??
    summary?.eligibility?.provisionalAssessment;

  const blockingError =
    (prepareMutation.error as ApiError | null) ??
    (markFiledMutation.error as ApiError | null) ??
    (omissionCheckMutation.error as ApiError | null) ??
    (paperInvoiceMutation.error as ApiError | null) ??
    (currentQuery.error as ApiError | null) ??
    (summaryQuery.error as ApiError | null);

  function confirmMarkFiled() {
    Alert.alert(
      '신고 완료',
      '홈택스에 입력을 마친 뒤 신고 완료로 처리합니다. 이후 해당 기간 거래 수정은 제한될 수 있습니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '신고 완료',
          onPress: () => {
            userActionGenRef.current += 1;
            markFiledMutation.mutate();
          },
        },
      ],
    );
  }

  const filingMeta = summary?.filing ?? currentQuery.data?.filing;
  const displayLabel = filingMeta?.displayLabel;
  const filingDueGuide = filingMeta?.filingDueGuide;
  const dueDateLabel =
    filingMeta?.dueDate != null
      ? formatIsoDateLabel(filingMeta.dueDate)
      : null;

  return (
    <>
      <Stack.Screen options={{ title: '부가세 신고' }} />
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        {currentQuery.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : null}

        {blockingError ? (
          <ErrorBanner message={blockingError.message} />
        ) : null}

        {displayLabel ? (
          <View style={styles.headingBlock}>
            <Text style={styles.heading}>{displayLabel}</Text>
            {filingDueGuide ? (
              <Text style={styles.periodGuide}>{filingDueGuide}</Text>
            ) : null}
            {dueDateLabel && !isFiled ? (
              <Text style={styles.periodGuide}>
                신고 기한 {dueDateLabel} (법정일, 연장 전)
              </Text>
            ) : null}
          </View>
        ) : null}

        {isFiled ? (
          <VatFiledNoticeCard
            displayLabel={displayLabel}
            showSmokeReset={DEV_TOOLS}
            smokeResetLoading={smokeResetMutation.isPending}
            onSmokeReset={() => {
              Alert.alert(
                '스모크 리셋',
                '신고 완료·집계 스냅샷을 되돌립니다. 스모크 테스트용이며 실제 신고 내역은 홈택스에 그대로입니다.',
                [
                  { text: '취소', style: 'cancel' },
                  {
                    text: '리셋',
                    style: 'destructive',
                    onPress: () => smokeResetMutation.mutate(),
                  },
                ],
              );
            }}
          />
        ) : null}

        {eligibility &&
        eligibility.status !== 'SELF_SERVE_AVAILABLE' &&
        !isProvisionalOnly ? (
          <SurfaceCard>
            {eligibility.reasons.map((reason) => (
              <Text key={reason} style={styles.reason}>
                · {reason}
              </Text>
            ))}
          </SurfaceCard>
        ) : null}

        {isProvisionalOnly && provisionalGuide ? (
          <VatProvisionalNoticeCard
            guide={provisionalGuide}
            filingDueGuide={filingDueGuide}
            dueDateLabel={dueDateLabel}
            reasons={
              eligibility?.reasons ??
              summary?.eligibility?.reasons ??
              []
            }
          />
        ) : isProvisionalOnly ? (
          <SurfaceCard>
            <Text style={styles.reason}>
              직전 과세기간 공급가액이 1.5억 원 미만으로 예정고지 대상입니다.
              홈택스·고지서의 납부 안내를 확인해 주세요.
            </Text>
          </SurfaceCard>
        ) : null}

        {prepareMutation.isPending || summaryQuery.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : null}

        {summary?.needsReprepare && !isFiled ? (
          <SurfaceCard>
            <Text style={styles.warning}>
              거래·중복 처리가 변경되었습니다. 다시 집계해 주세요.
            </Text>
            <PrimaryButton
              title="다시 집계"
              onPress={() => prepareMutation.mutate()}
              loading={prepareMutation.isPending}
            />
          </SurfaceCard>
        ) : null}

        {summary?.warnings.map((warning) => (
          <Text key={warning} style={styles.warning}>
            {warning}
          </Text>
        ))}

        {!isFiled &&
        ((summary?.duplicates.pendingBlockingCount ?? 0) > 0 ||
          (summary?.duplicates.pendingWarningCount ?? 0) > 0) ? (
          <SurfaceCard style={styles.duplicateCard}>
            <Text style={styles.duplicateTitle}>교차 중복 의심</Text>
            <Text style={styles.duplicateMeta}>
              BLOCKING {summary?.duplicates.pendingBlockingCount ?? 0} · WARNING{' '}
              {summary?.duplicates.pendingWarningCount ?? 0}
            </Text>
            {(summary?.duplicates.candidates ?? [])
              .filter((c) => !c.resolution)
              .map((candidate) => (
                <View key={candidate.pairKey} style={styles.duplicateRow}>
                  <Text style={styles.txMerchant}>{candidate.apMerchantName}</Text>
                  <Text style={styles.txMeta}>
                    세금계산서 + 카드 ({candidate.cardMerchantName})
                  </Text>
                  <PrimaryButton
                    title="세금계산서 유지 · 카드 제외"
                    variant="secondary"
                    onPress={() =>
                      resolveDuplicateMutation.mutate({
                        apTransactionId: candidate.apTransactionId,
                        cardTransactionId: candidate.cardTransactionId,
                      })
                    }
                    loading={resolveDuplicateMutation.isPending}
                  />
                </View>
              ))}
          </SurfaceCard>
        ) : null}

        {summary && isReviewing && !isProvisionalOnly
          ? summary.buckets.map((bucket) => (
              <BucketDrillDown key={bucket.code} bucket={bucket} />
            ))
          : null}

        {omissionPending ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel}>누락 확인</Text>
            <SurfaceCard style={styles.omissionCard}>
              <Text style={styles.omissionTitle}>누락된 종이계산서가 있나요?</Text>
              <Text style={styles.omissionHint}>
                매달 국세청 자료로 대부분 반영됩니다. 빠진 종이계산서(매입·매출)만
                추가해 주세요.
              </Text>
              {!canCompleteOmission ? (
                <Text style={styles.omissionBlocked}>
                  {eligibility?.reasons?.[0] ??
                    '신고 전 장부·거래 정리가 필요합니다. 위 안내를 먼저 해결해 주세요.'}
                </Text>
              ) : null}
              <View style={styles.omissionActions}>
                <PrimaryButton
                  title="누락 없어요"
                  variant="secondary"
                  loading={omissionCheckMutation.isPending}
                  disabled={!canCompleteOmission}
                  onPress={() => omissionCheckMutation.mutate()}
                  style={styles.omissionBtn}
                />
                <PrimaryButton
                  title="종이계산서 추가"
                  disabled={!canCompleteOmission}
                  onPress={() => setPaperModalOpen(true)}
                  style={styles.omissionBtn}
                />
              </View>
            </SurfaceCard>
          </View>
        ) : null}

        {showProvisionalAssessmentInput && filingId ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel}>예정고지</Text>
            <VatProvisionalAssessmentCard
              filingId={filingId}
              filingDueGuide={filingDueGuide}
              initialAmount={
                summary?.amounts.provisionalAssessmentTax ??
                currentQuery.data?.filing.amounts.provisionalAssessmentTax ??
                '0'
              }
              disabled={summary?.needsReprepare}
              loading={prepareMutation.isPending}
              onSaved={applyVatSummary}
            />
          </View>
        ) : null}

        {showManualSalesAdjustments && filingId ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel}>기타매출</Text>
            <VatOtherSalesCard
              filingId={filingId}
              initialSupply={
                summary?.amounts.otherSalesSupply ??
                currentQuery.data?.filing.amounts.otherSalesSupply ??
                '0'
              }
              initialVat={
                summary?.amounts.otherSalesVat ??
                currentQuery.data?.filing.amounts.otherSalesVat ??
                '0'
              }
              disabled={summary?.needsReprepare}
              loading={prepareMutation.isPending}
              onSaved={invalidateVat}
            />
          </View>
        ) : null}

        {isFiled ? null : (
          <>
            {summary?.hometaxPayload &&
            !isProvisionalOnly &&
            (isReviewing || isReady) ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>홈택스 입력값</Text>
                <VatHometaxReadyCard summary={summary} payload={summary.hometaxPayload} />
              </View>
            ) : null}

            {isReady ? (
              <>
                {summary?.hometaxGuideMessage ? (
                  <Text style={styles.guide}>{summary.hometaxGuideMessage}</Text>
                ) : (
                  <Text style={styles.guide}>
                    홈택스에 아래 값을 입력한 뒤 「홈택스 신고 완료」를 눌러 주세요.
                  </Text>
                )}
                <PrimaryButton
                  title="홈택스 신고 완료"
                  loading={markFiledMutation.isPending}
                  onPress={confirmMarkFiled}
                />
              </>
            ) : null}
          </>
        )}

        {summary?.hometaxPayload && isFiled ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel}>신고 완료 시점 홈택스 입력값</Text>
            <VatHometaxReadyCard summary={summary} payload={summary.hometaxPayload} />
          </View>
        ) : null}

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {summary ? (
        <VatPaperInvoiceModal
          visible={paperModalOpen}
          periodStart={summary.filing.periodStart}
          periodEnd={summary.filing.periodEnd}
          loading={paperInvoiceMutation.isPending}
          submitError={
            paperInvoiceMutation.error instanceof ApiError
              ? paperInvoiceMutation.error.message
              : null
          }
          onClose={() => {
            setPaperModalOpen(false);
            paperInvoiceMutation.reset();
          }}
          onSubmit={(values) => paperInvoiceMutation.mutate(values)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.screen,
    gap: spacing.gap,
    backgroundColor: colors.background,
  },
  headingBlock: {
    gap: 4,
  },
  heading: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  periodGuide: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  reason: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  warning: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  sectionBlock: {
    marginTop: 8,
    gap: 10,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.2,
    paddingHorizontal: 4,
  },
  bucketCard: { gap: spacing.gap },
  bucketTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  bucketMeta: { fontSize: 13, color: colors.textSecondary },
  bucketAmount: { fontSize: 14, color: colors.text },
  txRow: {
    paddingTop: 10,
    marginTop: 10,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
  },
  txMerchant: { fontSize: 14, fontWeight: '600', color: colors.text },
  txMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  duplicateCard: { gap: spacing.gap },
  duplicateTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  duplicateMeta: { fontSize: 13, color: colors.textSecondary },
  duplicateRow: { gap: spacing.gap, marginTop: spacing.gap },
  guide: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
    textAlign: 'center',
  },
  omissionCard: { gap: spacing.gap },
  omissionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  omissionHint: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  omissionBlocked: {
    fontSize: 13,
    color: colors.warnText,
    lineHeight: 18,
  },
  omissionActions: {
    flexDirection: 'row',
    gap: spacing.gap,
  },
  omissionBtn: { flex: 1, marginVertical: 0 },
  bottomSpacer: { height: 32 },
});
