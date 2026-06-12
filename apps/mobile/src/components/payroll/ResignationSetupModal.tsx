import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { formatIsoDateLabel, isValidIsoDateString } from '@/lib/date-input';
import { colors, spacing } from '@/theme/design';

type Props = {
  visible: boolean;
  employeeName: string;
  initialDate: string;
  saving?: boolean;
  validationError?: string | null;
  onCancel: () => void;
  onSave: (terminatedAt: string) => void;
};

export function ResignationSetupModal({
  visible,
  employeeName,
  initialDate,
  saving,
  validationError,
  onCancel,
  onSave,
}: Props) {
  const [date, setDate] = useState(initialDate);

  useEffect(() => {
    if (visible) {
      setDate(initialDate);
    }
  }, [visible, initialDate]);

  const trimmed = date.trim();
  const dateValid = trimmed.length === 0 || isValidIsoDateString(trimmed);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>퇴사 처리 — {employeeName}</Text>
          <Text style={styles.lead}>
            퇴사일은 원천징수이행상황신고서 A02(중도퇴사)의 귀속·YTD
            집계 기준이 됩니다. 퇴사월 급여를 지급하는 달의 신고에
            반영됩니다.
          </Text>

          <Text style={styles.label}>퇴사일 (필수)</Text>
          <TextInput
            style={[styles.input, !dateValid && styles.inputInvalid]}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            value={date}
            onChangeText={setDate}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {!dateValid ? (
            <Text style={styles.errorText}>
              YYYY-MM-DD 형식의 올바른 날짜를 입력해 주세요.
            </Text>
          ) : null}
          {validationError ? (
            <Text style={styles.errorText}>{validationError}</Text>
          ) : null}
          {dateValid && trimmed ? (
            <Text style={styles.hint}>
              입력: {formatIsoDateLabel(trimmed)} — 해당 월 원천세 신고 시
              A02 행에 YTD 지급·정산 조정이 표시됩니다.
            </Text>
          ) : (
            <Text style={styles.hint}>
              예: 2026-05-31 (5월 귀속·퇴사월 신고에 포함)
            </Text>
          )}

          <View style={styles.actions}>
            <PrimaryButton
              title="취소"
              variant="secondary"
              onPress={onCancel}
              disabled={saving}
              style={styles.actionBtn}
            />
            <PrimaryButton
              title="저장"
              loading={saving}
              onPress={() => {
                if (!isValidIsoDateString(trimmed)) {
                  return;
                }
                onSave(trimmed);
              }}
              disabled={!isValidIsoDateString(trimmed)}
              style={styles.actionBtn}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: spacing.screen,
  },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: spacing.screen,
    gap: 10,
  },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  lead: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  label: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  input: {
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
    color: colors.text,
  },
  inputInvalid: { borderColor: colors.danger },
  errorText: { fontSize: 12, color: colors.danger, lineHeight: 18 },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: spacing.gap, marginTop: 4 },
  actionBtn: { flex: 1 },
});
