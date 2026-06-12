import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter, useSegments } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  getTransactionDetail,
  patchTransactionReview,
} from '@/api/endpoints/transactions';
import type { ReviewAnswerValue, ReviewQuestion } from '@/api/types';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ReviewBadge } from '@/components/ReviewBadge';
import {
  getReviewAnswerOptions,
  REVIEW_ANSWER_LABEL,
} from '@/constants/reviewAnswers';
import { canPatchReview, isLocked } from '@/constants/transactionStatus';
import { queryKeys } from '@/hooks/queries/keys';
import {
  fallbackAccountLine,
  formatClassificationSummary,
  shouldShowAccountClassification,
} from '@/lib/classificationDisplay';
import { formatAmount, formatDate } from '@/lib/format';

const MEMO_AUTOSAVE_MS = 500;

export default function TransactionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const segments = useSegments();
  const isSalesReviewScreen = segments.includes('sales-review');
  const queryClient = useQueryClient();
  const [memo, setMemo] = useState('');
  const [businessNumber, setBusinessNumber] = useState('');
  const [answers, setAnswers] = useState<
    Record<string, ReviewAnswerValue>
  >({});
  const memoHydrated = useRef(false);
  const skipNextAutosave = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

  const detailQuery = useQuery({
    queryKey: queryKeys.transactionDetail(id ?? ''),
    queryFn: () => getTransactionDetail(id!),
    enabled: !!id,
  });

  const data = detailQuery.data;
  const tx = data?.transaction;
  const editable = data?.flags.editable ?? false;
  const status = tx?.status;
  const memoRequired = data?.flags.memoRequired ?? false;
  const memoMinLength = data?.flags.memoMinLength ?? 5;

  /** 거래가 바뀔 때만 서버 값으로 초기화 — 메모 autosave refetch 시 로컬 답 선택이 풀리지 않게 */
  useEffect(() => {
    if (!data?.transaction?.id) return;
    skipNextAutosave.current = true;
    if (data.memos?.[0]?.body) setMemo(data.memos[0].body);
    else setMemo('');
    const initial: Record<string, ReviewAnswerValue> = {};
    for (const q of data.reviewQuestions ?? []) {
      if (q.answer?.answerValue) initial[q.id] = q.answer.answerValue;
    }
    setAnswers(initial);
    memoHydrated.current = true;
  }, [data?.transaction?.id]);

  const pendingQuestions = useMemo(
    () =>
      (data?.reviewQuestions ?? []).filter((q) => q.status === 'PENDING'),
    [data?.reviewQuestions],
  );

  const allQuestionsAnswered = useMemo(() => {
    if (pendingQuestions.length === 0) return true;
    return pendingQuestions.every((q) => answers[q.id] != null);
  }, [pendingQuestions, answers]);

  const memoValid = !memoRequired || memo.trim().length >= memoMinLength;
  const needsVendorBusinessNumber =
    data?.flags.needsVendorBusinessNumber ?? false;
  const vendorBusinessNumberValid =
    !needsVendorBusinessNumber || businessNumber.replace(/\D/g, '').length === 10;

  const canShowConfirmButton =
    tx?.reviewBadge === 'NEEDS_CONFIRMATION' ||
    tx?.reviewBadge === 'ACCOUNTING_PENDING';

  const confirmEnabled =
    canShowConfirmButton &&
    editable &&
    !isLocked(tx?.status ?? 'RAW') &&
    allQuestionsAnswered &&
    memoValid &&
    vendorBusinessNumberValid;

  const vendorSaveMutation = useMutation({
    mutationFn: (bn: string) =>
      patchTransactionReview(id!, { businessNumber: bn }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.transactionDetail(id!),
      });
    },
  });

  useEffect(() => {
    if (!tx?.id) return;
    if (tx.vendor?.businessNumber) {
      setBusinessNumber(tx.vendor.businessNumber);
    } else {
      setBusinessNumber('');
    }
  }, [tx?.id, tx?.vendor?.businessNumber]);

  useEffect(() => {
    if (!needsVendorBusinessNumber || !editable || !id) return;
    const digits = businessNumber.replace(/\D/g, '');
    if (digits.length !== 10) return;
    if (tx?.vendor?.businessNumber === digits) return;

    const timer = setTimeout(() => {
      vendorSaveMutation.mutate(businessNumber);
    }, MEMO_AUTOSAVE_MS);

    return () => clearTimeout(timer);
  }, [
    businessNumber,
    needsVendorBusinessNumber,
    editable,
    id,
    tx?.vendor?.businessNumber,
  ]);

  const showAccountClassification =
    tx != null && shouldShowAccountClassification(tx.reviewBadge);
  const classificationSummary = showAccountClassification
    ? formatClassificationSummary(
        tx?.accountLine ??
          fallbackAccountLine(tx?.accountTitle, tx?.subAccountTitle),
        tx?.classificationVatStatus ?? tx?.vatStatus,
      )
    : null;

  const autosaveMutation = useMutation({
    mutationFn: (body: string) =>
      patchTransactionReview(id!, { memo: body }),
  });

  const confirmMutation = useMutation({
    mutationFn: () =>
      patchTransactionReview(id!, {
        action: 'CONFIRM_ACCOUNTING',
        memo: memo.trim() || undefined,
        answers: Object.entries(answers).map(([questionId, answerValue]) => ({
          questionId,
          answerValue,
        })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.transactionDetail(id!),
      });
      queryClient.invalidateQueries({ queryKey: ['transactions', 'review'] });
      queryClient.invalidateQueries({ queryKey: ['transactions', 'sales-review'] });
      queryClient.invalidateQueries({ queryKey: ['closing'] });

      Alert.alert(
        '회계 처리 완료',
        '회계 처리가 완료되었습니다.',
        [
          {
            text: '확인',
            onPress: () => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(app)/transactions');
              }
            },
          },
        ],
        { cancelable: false },
      );
    },
  });

  useEffect(() => {
    if (!id || !memoHydrated.current || !canPatchReview(tx?.status ?? 'RAW', editable)) {
      return;
    }
    if (skipNextAutosave.current) {
      skipNextAutosave.current = false;
      return;
    }

    const timer = setTimeout(() => {
      autosaveMutation.mutate(memo);
    }, MEMO_AUTOSAVE_MS);

    return () => clearTimeout(timer);
  }, [memo, id, editable, tx?.status]);

  if (!id) {
    return (
      <View style={styles.center}>
        <Text>거래 ID가 없습니다.</Text>
      </View>
    );
  }

  if (detailQuery.isLoading || !tx) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: isSalesReviewScreen ? '매출 세금계산서 검토' : '거래 검토',
        }}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Text style={styles.merchant}>{tx.merchantName ?? '(가맹점 없음)'}</Text>
        <ReviewBadge kind={tx.reviewBadge} />
      </View>
      <Text style={styles.row}>
        {formatDate(tx.transactionDate)} · {formatAmount(tx.amount)}원
      </Text>
      {classificationSummary ? (
        <Text style={styles.classification}>{classificationSummary}</Text>
      ) : null}

      {data?.arClosingNotice ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{data.arClosingNotice}</Text>
        </View>
      ) : null}

      {needsVendorBusinessNumber ? (
        <Section title="거래처 (사업자번호)">
          <Text style={styles.memoHint}>
            {tx.processingKind === 'AR_OCCURRENCE'
              ? '매출 세금계산서 공급받는자 사업자등록번호 10자리를 입력해 주세요.'
              : '세금계산서 공급자 사업자등록번호 10자리를 입력해 주세요.'}
          </Text>
          <TextInput
            style={styles.memoInput}
            value={businessNumber}
            onChangeText={setBusinessNumber}
            placeholder="123-45-67890"
            keyboardType="number-pad"
            editable={editable && !isLocked(tx.status)}
          />
          {vendorSaveMutation.isPending ? (
            <Text style={styles.memoHint}>거래처 연결 중…</Text>
          ) : null}
        </Section>
      ) : null}

      {pendingQuestions.length > 0 ? (
        <Section title="검토 질문">
          {pendingQuestions.map((q) => (
            <QuestionBlock
              key={q.id}
              question={q}
              selected={answers[q.id]}
              onSelect={(v) =>
                setAnswers((prev) => ({ ...prev, [q.id]: v }))
              }
              disabled={!editable || isLocked(tx.status)}
            />
          ))}
        </Section>
      ) : null}

      <Section title="메모">
        {memoRequired ? (
          <Text style={styles.memoHint}>
            확인필요 거래는 메모 {memoMinLength}자 이상 필수 (증빙·결산용)
          </Text>
        ) : null}
        <TextInput
          style={styles.memoInput}
          multiline
          value={memo}
          onChangeText={setMemo}
          editable={canPatchReview(tx.status, editable)}
          placeholder="어떤 용도인지 간단히 적어주세요"
          onFocus={() => {
            setTimeout(() => {
              scrollRef.current?.scrollToEnd({ animated: true });
            }, 150);
          }}
        />
        {autosaveMutation.isPending ? (
          <Text style={styles.autosave}>메모 저장 중…</Text>
        ) : null}
      </Section>

      <ErrorBanner error={confirmMutation.error ?? autosaveMutation.error} />

      {canShowConfirmButton && editable && !isLocked(tx.status) ? (
        <PrimaryButton
          title="회계 처리 확정"
          loading={confirmMutation.isPending}
          disabled={!confirmEnabled}
          onPress={() => confirmMutation.mutate()}
        />
      ) : null}

      {tx.reviewBadge === 'ACCOUNTING_COMPLETED' ? (
        <View style={styles.doneBox}>
          <Text style={styles.doneTitle}>회계 확정 완료</Text>
        </View>
      ) : null}

      {status === 'ACCOUNTING_PROCESSING' ? (
        <Text style={styles.row}>회계 처리 중…</Text>
      ) : null}

      {!editable || isLocked(tx.status) ? (
        tx.reviewBadge !== 'ACCOUNTING_COMPLETED' ? (
          <Text style={styles.locked}>수정 불가 상태입니다.</Text>
        ) : null
      ) : null}
      </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function QuestionBlock({
  question,
  selected,
  onSelect,
  disabled,
}: {
  question: ReviewQuestion;
  selected?: ReviewAnswerValue;
  onSelect: (v: ReviewAnswerValue) => void;
  disabled: boolean;
}) {
  const options = getReviewAnswerOptions(question);

  return (
    <View style={styles.question}>
      <Text style={styles.qPrompt}>{question.promptText}</Text>
      {options.map((opt) => (
        <Pressable
          key={opt}
          style={[
            styles.qOption,
            selected === opt && styles.qOptionActive,
            disabled && styles.qDisabled,
          ]}
          disabled={disabled}
          onPress={() => onSelect(opt)}
        >
          <Text>{REVIEW_ANSWER_LABEL[opt]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 160 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  merchant: { fontSize: 20, fontWeight: '700', flex: 1, marginRight: 8 },
  row: { fontSize: 14, marginBottom: 4, color: '#334155' },
  classification: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0f172a',
    marginBottom: 12,
  },
  section: { marginTop: 16 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  memoHint: { fontSize: 12, color: '#64748b', marginBottom: 6 },
  autosave: { fontSize: 11, color: '#94a3b8', marginTop: 4 },
  memoInput: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    padding: 10,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  question: { marginBottom: 12 },
  qPrompt: { fontSize: 14, marginBottom: 8 },
  qOption: {
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 6,
    marginBottom: 4,
  },
  qOptionActive: { borderColor: '#2563eb', backgroundColor: '#eff6ff' },
  qDisabled: { opacity: 0.5 },
  locked: { color: '#64748b', marginVertical: 8, fontStyle: 'italic' },
  doneBox: {
    backgroundColor: '#ecfdf5',
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
  },
  doneTitle: { fontWeight: '700', color: '#065f46' },
  noticeBox: {
    backgroundColor: '#fff7ed',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  noticeText: { fontSize: 13, color: '#9a3412', lineHeight: 18 },
});
