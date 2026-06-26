import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  postVatProvisionalAssessment,
  type VatFilingSummaryData,
} from '@/api/endpoints/vat';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { colors, spacing } from '@/theme/design';

const SAVE_DEBOUNCE_MS = 600;
const SAVED_MESSAGE_MS = 2000;

type Props = {
  filingId: string;
  initialAmount: string;
  filingDueGuide?: string | null;
  disabled?: boolean;
  loading?: boolean;
  onSaved: (summary: VatFilingSummaryData) => void | Promise<void>;
};

function parseAmountInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return 0;
  }
  return Number(digits);
}

export function VatProvisionalAssessmentCard({
  filingId,
  initialAmount,
  filingDueGuide,
  disabled = false,
  loading = false,
  onSaved,
}: Props) {
  const [value, setValue] = useState(initialAmount);
  const [saving, setSaving] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastSavedRef = useRef(parseAmountInput(initialAmount));
  const savedMessageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const parsed = parseAmountInput(initialAmount);
    setValue(initialAmount);
    lastSavedRef.current = parsed;
  }, [initialAmount]);

  useEffect(() => {
    return () => {
      if (savedMessageTimerRef.current) {
        clearTimeout(savedMessageTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (disabled || loading) return;

    const parsed = parseAmountInput(value);
    if (parsed === lastSavedRef.current) return;

    const timer = setTimeout(() => {
      void persist(parsed);
    }, SAVE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [value, disabled, loading, filingId]);

  async function persist(amount: number) {
    if (amount === lastSavedRef.current) return;

    setSaving(true);
    setShowSaved(false);
    setError(null);
    if (savedMessageTimerRef.current) {
      clearTimeout(savedMessageTimerRef.current);
      savedMessageTimerRef.current = null;
    }

    try {
      const summary = await postVatProvisionalAssessment(filingId, amount);
      await onSaved(summary);
      lastSavedRef.current = amount;
      setShowSaved(true);
      savedMessageTimerRef.current = setTimeout(() => {
        setShowSaved(false);
        savedMessageTimerRef.current = null;
      }, SAVED_MESSAGE_MS);
    } catch (err) {
      setError(err instanceof Error ? err.message : '반영에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  }

  const preview = parseAmountInput(value);
  const inputLocked = disabled || loading || saving;

  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.title}>예정고지세액 (24)</Text>
      {filingDueGuide ? (
        <Text style={styles.periodGuide}>{filingDueGuide}</Text>
      ) : null}
      <Text style={styles.hint}>
        국세청·우편 고지서의 「예정고지세액」을 그대로 입력해 주세요. 없으면 0원입니다.
        확정 신고(1~6월·7~12월)에서만 해당합니다.
      </Text>
      <Text style={styles.fieldLabel}>예정고지세액</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={setValue}
        keyboardType="number-pad"
        placeholder="0"
        editable={!inputLocked}
      />
      <View style={styles.previewRow}>
        {saving ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : null}
        <Text style={[styles.preview, saving && styles.previewMuted]}>
          입력값: {formatAmount(preview)}원 → 홈택스 (24)란
        </Text>
      </View>
      {showSaved && !saving ? (
        <Text style={styles.saved}>반영되었습니다.</Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.gap },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  periodGuide: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  hint: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  input: {
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 20,
  },
  preview: { fontSize: 13, color: colors.textSecondary, flex: 1 },
  previewMuted: { color: colors.textMuted },
  saved: { fontSize: 13, color: colors.okText, fontWeight: '600' },
  error: { fontSize: 13, color: colors.danger },
});
