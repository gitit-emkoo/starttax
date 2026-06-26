import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { postVatOtherSales } from '@/api/endpoints/vat';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { colors, spacing } from '@/theme/design';

type Props = {
  filingId: string;
  initialSupply: string;
  initialVat: string;
  disabled?: boolean;
  loading?: boolean;
  onSaved: () => void;
};

function parseAmountInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return 0;
  }
  return Number(digits);
}

export function VatOtherSalesCard({
  filingId,
  initialSupply,
  initialVat,
  disabled = false,
  loading = false,
  onSaved,
}: Props) {
  const [supply, setSupply] = useState(initialSupply);
  const [vat, setVat] = useState(initialVat);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSupply(initialSupply);
    setVat(initialVat);
  }, [initialSupply, initialVat]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await postVatOtherSales(filingId, {
        supplyAmount: parseAmountInput(supply),
        vatAmount: parseAmountInput(vat),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  }

  const previewSupply = parseAmountInput(supply);
  const previewVat = parseAmountInput(vat);

  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.title}>기타매출 (4)</Text>
      <Text style={styles.hint}>
        홈택스에 잡힌 매출(세금계산서·카드·현금 발행)과 종이계산서로 넣은
        매출을 제외하고, 광고료·플랫폼 정산(Play·App Store 등) 등 추가 매출이
        있을 때만 입력하세요.{'\n'}
        없으면 비워 두거나 0으로 두세요. (3) 카드·현금 매출은 「이번 달
        할일」에서 이미 반영됩니다.
      </Text>
      <Text style={styles.fieldLabel}>공급가액</Text>
      <TextInput
        style={styles.input}
        value={supply}
        onChangeText={setSupply}
        keyboardType="number-pad"
        placeholder="0"
        editable={!disabled && !loading && !saving}
      />
      <Text style={styles.fieldLabel}>세액</Text>
      <TextInput
        style={styles.input}
        value={vat}
        onChangeText={setVat}
        keyboardType="number-pad"
        placeholder="0"
        editable={!disabled && !loading && !saving}
      />
      <Text style={styles.preview}>
        공급가 {formatAmount(previewSupply)}원 · 세액 {formatAmount(previewVat)}원 →
        홈택스 (4)란
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton
        title="기타매출 저장"
        variant="secondary"
        loading={saving}
        disabled={disabled || loading}
        onPress={handleSave}
      />
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.gap },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  preview: { fontSize: 13, color: colors.textSecondary },
  error: { fontSize: 13, color: colors.danger },
});
