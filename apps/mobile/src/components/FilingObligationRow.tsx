import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { FilingDisplayStatus } from '@/lib/filing-obligation-status';
import { filingStatusLabel } from '@/lib/filing-obligation-status';
import { colors } from '@/theme/design';

type Props = {
  title: string;
  subtitle: string;
  status: FilingDisplayStatus;
  onPress?: () => void;
};

export function FilingObligationRow({
  title,
  subtitle,
  status,
  onPress,
}: Props) {
  const disabled = status === 'DISABLED' || !onPress;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        disabled && styles.rowDisabled,
        pressed && !disabled && styles.rowPressed,
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      <View style={styles.body}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <View style={[styles.badge, badgeStyle(status)]}>
        <Text style={[styles.badgeText, badgeTextStyle(status)]}>
          {filingStatusLabel(status)}
        </Text>
      </View>
    </Pressable>
  );
}

function badgeStyle(status: FilingDisplayStatus) {
  switch (status) {
    case 'COMPLETED':
      return styles.badgeOk;
    case 'IN_PROGRESS':
      return styles.badgeProgress;
    case 'DISABLED':
      return styles.badgeMuted;
    default:
      return styles.badgeMuted;
  }
}

function badgeTextStyle(status: FilingDisplayStatus) {
  switch (status) {
    case 'COMPLETED':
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
  body: { flex: 1, paddingRight: 8 },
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
  badgeOk: { backgroundColor: colors.okBg },
  badgeProgress: { backgroundColor: colors.progressBg },
  badgeText: { fontSize: 11, fontWeight: '600' },
  badgeTextMuted: { color: colors.textMuted },
  badgeTextOk: { color: colors.okText },
  badgeTextProgress: { color: colors.progressText },
});
