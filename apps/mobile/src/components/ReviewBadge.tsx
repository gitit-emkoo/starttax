import { StyleSheet, Text, View } from 'react-native';

export type ReviewBadgeKind =
  | 'NEEDS_CONFIRMATION'
  | 'ACCOUNTING_PENDING'
  | 'ACCOUNTING_COMPLETED';

const LABEL: Record<ReviewBadgeKind, string> = {
  NEEDS_CONFIRMATION: '확인필요',
  ACCOUNTING_PENDING: '회계확정 대기',
  ACCOUNTING_COMPLETED: '회계확정 완료',
};

interface Props {
  kind: ReviewBadgeKind;
}

export function ReviewBadge({ kind }: Props) {
  const styleKey =
    kind === 'ACCOUNTING_COMPLETED'
      ? 'completed'
      : kind === 'ACCOUNTING_PENDING'
        ? 'pending'
        : 'needs';

  return (
    <View style={[styles.badge, styles[styleKey]]}>
      <Text style={[styles.text, styles[`${styleKey}Text`]]}>{LABEL[kind]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  completed: {
    backgroundColor: '#dcfce7',
  },
  pending: {
    backgroundColor: '#dbeafe',
  },
  needs: {
    backgroundColor: '#fef3c7',
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
  completedText: {
    color: '#166534',
  },
  pendingText: {
    color: '#1e40af',
  },
  needsText: {
    color: '#92400e',
  },
});
