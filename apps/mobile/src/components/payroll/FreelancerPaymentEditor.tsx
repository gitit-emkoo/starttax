import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  postPaymentStatementLine,
  type PaymentStatementLine,
} from '@/api/endpoints/payment-statement';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import {
  BUSINESS_INCOME_WITHHOLDING_RATE_LABEL,
  calcBusinessIncomeWithholding,
} from '@/lib/business-income-withholding';
import { lastDayOfMonthIso } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

type Props = {
  paymentYear: number;
  paymentMonth: number;
  editable: boolean;
  lines: PaymentStatementLine[];
  onChanged: () => Promise<void>;
};

export function FreelancerPaymentEditor({
  paymentYear,
  paymentMonth,
  editable,
  lines,
  onChanged,
}: Props) {
  const queryClient = useQueryClient();
  const [payeeName, setPayeeName] = useState('');
  const [grossAmount, setGrossAmount] = useState('');
  const [businessNumber, setBusinessNumber] = useState('');

  const grossAmountNumber = useMemo(
    () => Number(grossAmount.replace(/,/g, '')) || 0,
    [grossAmount],
  );
  const withholdingPreview = useMemo(
    () =>
      grossAmountNumber > 0
        ? calcBusinessIncomeWithholding(grossAmountNumber)
        : null,
    [grossAmountNumber],
  );

  const defaultPaymentDate = useMemo(
    () => lastDayOfMonthIso(paymentYear, paymentMonth),
    [paymentYear, paymentMonth],
  );

  const addLineMutation = useMutation({
    mutationFn: () =>
      postPaymentStatementLine({
        paymentYear,
        paymentMonth,
        payeeName: payeeName.trim(),
        businessRegistrationNumber: businessNumber.trim() || undefined,
        paymentDate: defaultPaymentDate,
        grossAmount: grossAmountNumber,
      }),
    onSuccess: async () => {
      setPayeeName('');
      setGrossAmount('');
      setBusinessNumber('');
      await queryClient.invalidateQueries({
        queryKey: ['payment-statements'],
      });
      await onChanged();
    },
  });

  return (
    <>
      {lines.length > 0 ? (
        <SurfaceCard>
          <Text style={styles.sectionTitle}>등록된 지급</Text>
          {lines.map((line) => (
            <View key={line.id} style={styles.lineRow}>
              <Text style={styles.lineName}>{line.payeeName}</Text>
              <Text style={styles.lineMeta}>
                지급 {formatAmount(Number(line.grossAmount))}원 · 원천{' '}
                {formatAmount(Number(line.withholdingTax))}원
              </Text>
            </View>
          ))}
        </SurfaceCard>
      ) : null}

      {editable ? (
        <SurfaceCard>
          <Text style={styles.sectionTitle}>지급 추가</Text>
          <Text style={styles.fieldLabel}>수취인</Text>
          <TextInput
            style={styles.input}
            value={payeeName}
            onChangeText={setPayeeName}
            placeholder="프리랜서 이름"
          />
          <Text style={styles.fieldLabel}>지급액 (원)</Text>
          <TextInput
            style={styles.input}
            value={grossAmount}
            onChangeText={setGrossAmount}
            keyboardType="number-pad"
            placeholder="1000000"
          />
          <Text style={styles.withholdingHint}>
            원천징수 {BUSINESS_INCOME_WITHHOLDING_RATE_LABEL} 자동 계산
            {withholdingPreview != null
              ? ` · ${formatAmount(withholdingPreview)}원`
              : ''}
          </Text>
          <Text style={styles.fieldLabel}>사업자번호 (선택)</Text>
          <TextInput
            style={styles.input}
            value={businessNumber}
            onChangeText={setBusinessNumber}
            placeholder="0000000000"
          />
          <PrimaryButton
            title="지급 내역 저장"
            loading={addLineMutation.isPending}
            onPress={() => addLineMutation.mutate()}
          />
          <ErrorBanner error={addLineMutation.error} />
        </SurfaceCard>
      ) : (
        <SurfaceCard compact style={styles.lockedCard}>
          <Text style={styles.lockedText}>
            이미 신고 완료된 달은 수정할 수 없습니다.
          </Text>
        </SurfaceCard>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 10,
  },
  lineRow: { marginBottom: 10 },
  lineName: { fontSize: 15, fontWeight: '600', color: colors.text },
  lineMeta: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  withholdingHint: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: '#fff',
  },
  lockedCard: { backgroundColor: colors.background },
  lockedText: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
});
