import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TaskDisplayStatus } from '@/lib/monthly-task-status';
import { taskStatusLabel } from '@/lib/monthly-task-status';
import type { UploadAxisCheckState } from '@/lib/monthly-task-gates';
import { colors } from '@/theme/design';

type Props = {
  order: number;
  title: string;
  subtitle: string;
  status: TaskDisplayStatus;
  /** 카드·계산서 업로드 행 — docs/22 ✓ */
  uploadCheck?: UploadAxisCheckState | null;
  onPress?: () => void;
};

export function MonthlyTaskRow({
  order,
  title,
  subtitle,
  status,
  uploadCheck = null,
  onPress,
}: Props) {
  const isDisabled = status === 'DISABLED' || (status === 'LOCKED' && !onPress);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        isDisabled && styles.rowDisabled,
        pressed && onPress && styles.rowPressed,
      ]}
      onPress={onPress}
      disabled={!onPress}
    >
      <View style={styles.order}>
        <Text style={styles.orderText}>{order}</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <View style={styles.trailing}>
        {uploadCheck != null ? <CheckMark state={uploadCheck} /> : null}
        {uploadCheck == null || status === 'LOCKED' || status === 'NEED_ACTION' ? (
          <View style={[styles.badge, badgeStyle(status)]}>
            <Text style={[styles.badgeText, badgeTextStyle(status)]}>
              {taskStatusLabel(status)}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function CheckMark({ state }: { state: UploadAxisCheckState }) {
  const done = state === 'DONE';
  const pending = state === 'PENDING_REVIEW';
  return (
    <View
      style={[
        styles.checkCircle,
        done && styles.checkDone,
        pending && styles.checkPending,
        state === 'NOT_STARTED' && styles.checkMuted,
      ]}
    >
      <Text
        style={[
          styles.checkGlyph,
          done && styles.checkGlyphDone,
          pending && styles.checkGlyphPending,
        ]}
      >
        ✓
      </Text>
    </View>
  );
}

function badgeStyle(status: TaskDisplayStatus) {
  switch (status) {
    case 'NEED_ACTION':
      return styles.badgeWarn;
    case 'COMPLETED':
      return styles.badgeOk;
    case 'WAIVED':
      return styles.badgeOk;
    case 'IN_PROGRESS':
      return styles.badgeProgress;
    case 'LOCKED':
      return styles.badgeMuted;
    default:
      return styles.badgeMuted;
  }
}

function badgeTextStyle(status: TaskDisplayStatus) {
  switch (status) {
    case 'NEED_ACTION':
      return styles.badgeTextWarn;
    case 'COMPLETED':
      return styles.badgeTextOk;
    case 'WAIVED':
      return styles.badgeTextOk;
    case 'IN_PROGRESS':
      return styles.badgeTextProgress;
    default:
      return styles.badgeTextMuted;
  }
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 12,
  },
  rowPressed: { backgroundColor: colors.primarySoft },
  rowDisabled: { opacity: 0.55 },
  order: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  orderText: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  body: { flex: 1, paddingRight: 8 },
  trailing: { alignItems: 'flex-end', gap: 6 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 3,
    lineHeight: 18,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeMuted: { backgroundColor: colors.background },
  badgeWarn: { backgroundColor: colors.warnBg },
  badgeOk: { backgroundColor: colors.okBg },
  badgeProgress: { backgroundColor: colors.progressBg },
  badgeText: { fontSize: 11, fontWeight: '600' },
  badgeTextMuted: { color: colors.textMuted },
  badgeTextWarn: { color: colors.warnText },
  badgeTextOk: { color: colors.okText },
  badgeTextProgress: { color: colors.progressText },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.handle,
    backgroundColor: colors.background,
  },
  checkMuted: { borderColor: colors.handle },
  checkPending: {
    borderColor: colors.textMuted,
    backgroundColor: colors.background,
  },
  checkDone: {
    borderColor: colors.okText,
    backgroundColor: colors.okBg,
  },
  checkGlyph: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  checkGlyphPending: { color: colors.textSecondary },
  checkGlyphDone: { color: colors.okText },
});
