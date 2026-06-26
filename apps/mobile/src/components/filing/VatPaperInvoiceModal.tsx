import { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, radius, spacing } from '@/theme/design';

export type VatPaperInvoiceDirection = 'PURCHASE' | 'SALES';

export type VatPaperInvoiceFormValues = {
  direction: VatPaperInvoiceDirection;
  transactionDate: string;
  merchantName: string;
  businessNumber: string;
  supplyAmount: string;
  vatAmount: string;
};

type Props = {
  visible: boolean;
  periodStart: string;
  periodEnd: string;
  loading?: boolean;
  submitError?: string | null;
  onClose: () => void;
  onSubmit: (values: VatPaperInvoiceFormValues) => void;
};

function suggestVatFromSupply(supply: string): string {
  const n = Number(supply.replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return '';
  return String(Math.round(n * 0.1));
}

function DirectionChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.directionChip, selected && styles.directionChipActive]}
      onPress={onPress}
    >
      <Text style={[styles.directionChipText, selected && styles.directionChipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function VatPaperInvoiceModal({
  visible,
  periodStart,
  periodEnd,
  loading,
  submitError,
  onClose,
  onSubmit,
}: Props) {
  const [direction, setDirection] = useState<VatPaperInvoiceDirection>('PURCHASE');
  const [transactionDate, setTransactionDate] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [businessNumber, setBusinessNumber] = useState('');
  const [supplyAmount, setSupplyAmount] = useState('');
  const [vatAmount, setVatAmount] = useState('');

  function resetAndClose() {
    setDirection('PURCHASE');
    setTransactionDate('');
    setMerchantName('');
    setBusinessNumber('');
    setSupplyAmount('');
    setVatAmount('');
    onClose();
  }

  function handleSubmit() {
    if (!transactionDate.trim() || !isValidIsoDate(transactionDate.trim())) {
      Alert.alert('입력 확인', '작성일을 YYYY-MM-DD 형식으로 입력해 주세요.');
      return;
    }
    if (!merchantName.trim()) {
      Alert.alert('입력 확인', '거래처명을 입력해 주세요.');
      return;
    }
    if (businessNumber.trim().length !== 10) {
      Alert.alert('입력 확인', '사업자등록번호 10자리를 입력해 주세요.');
      return;
    }
    if (!supplyAmount || Number(supplyAmount) <= 0) {
      Alert.alert('입력 확인', '공급가액을 입력해 주세요.');
      return;
    }
    onSubmit({
      direction,
      transactionDate: transactionDate.trim(),
      merchantName: merchantName.trim(),
      businessNumber: businessNumber.trim(),
      supplyAmount,
      vatAmount,
    });
  }

  function isValidIsoDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(`${value}T00:00:00`);
    return !Number.isNaN(d.getTime());
  }

  function handleSupplyChange(value: string) {
    const digits = value.replace(/[^\d]/g, '');
    setSupplyAmount(digits);
    if (!vatAmount || vatAmount === suggestVatFromSupply(supplyAmount)) {
      setVatAmount(suggestVatFromSupply(digits));
    }
  }

  useEffect(() => {
    if (!visible) {
      setDirection('PURCHASE');
      setTransactionDate('');
      setMerchantName('');
      setBusinessNumber('');
      setSupplyAmount('');
      setVatAmount('');
    }
  }, [visible]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={resetAndClose}
    >
      <Pressable style={styles.overlay} onPress={resetAndClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardWrap}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetContent}
            >
              <Text style={styles.title}>종이계산서 추가</Text>
              <Text style={styles.hint}>
                신고 기간 {periodStart} ~ {periodEnd} 안의 거래만 추가할 수 있어요.
              </Text>

              <Text style={styles.groupLabel}>구분</Text>
              <View style={styles.directionRow}>
                <DirectionChip
                  label="매입"
                  selected={direction === 'PURCHASE'}
                  onPress={() => setDirection('PURCHASE')}
                />
                <DirectionChip
                  label="매출"
                  selected={direction === 'SALES'}
                  onPress={() => setDirection('SALES')}
                />
              </View>

              <Text style={styles.groupLabel}>작성일</Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
                value={transactionDate}
                onChangeText={setTransactionDate}
                autoCapitalize="none"
              />

              <Text style={styles.groupLabel}>거래처</Text>
              <TextInput
                style={styles.input}
                placeholder={direction === 'SALES' ? '공급받는자 상호' : '공급자 상호'}
                placeholderTextColor={colors.textMuted}
                value={merchantName}
                onChangeText={setMerchantName}
              />

              <Text style={styles.groupLabel}>사업자등록번호</Text>
              <TextInput
                style={styles.input}
                placeholder="10자리"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={businessNumber}
                onChangeText={(v) =>
                  setBusinessNumber(v.replace(/[^\d]/g, '').slice(0, 10))
                }
              />

              <Text style={styles.groupLabel}>공급가액</Text>
              <TextInput
                style={styles.input}
                placeholder="원"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={supplyAmount}
                onChangeText={handleSupplyChange}
              />

              <Text style={styles.groupLabel}>부가세</Text>
              <TextInput
                style={styles.input}
                placeholder="원"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={vatAmount}
                onChangeText={(v) => setVatAmount(v.replace(/[^\d]/g, ''))}
              />

              {submitError ? (
                <Text style={styles.errorText}>{submitError}</Text>
              ) : null}

              <View style={styles.actions}>
                <PrimaryButton
                  title="취소"
                  variant="secondary"
                  onPress={resetAndClose}
                  style={styles.actionBtn}
                />
                <PrimaryButton
                  title="추가 후 재집계"
                  loading={loading}
                  onPress={handleSubmit}
                  style={styles.actionBtn}
                />
              </View>
            </ScrollView>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.dim,
  },
  keyboardWrap: {
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    maxHeight: '92%',
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: colors.handle,
    borderRadius: radius.handle,
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  sheetContent: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.screen + 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 8,
  },
  hint: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: spacing.gap,
  },
  groupLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 16,
    marginBottom: 8,
  },
  directionRow: {
    flexDirection: 'row',
    gap: spacing.gap,
  },
  directionChip: {
    flex: 1,
    borderRadius: radius.button,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  directionChipActive: {
    backgroundColor: colors.primarySoft,
  },
  directionChipText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  directionChipTextActive: {
    color: colors.primary,
  },
  input: {
    backgroundColor: colors.background,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.text,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.gap,
    marginTop: 24,
  },
  actionBtn: { flex: 1, marginVertical: 0 },
  errorText: {
    marginTop: 12,
    fontSize: 13,
    color: colors.danger,
    lineHeight: 18,
  },
});
