import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SurfaceCard } from '@/components/SurfaceCard';
import { colors, spacing } from '@/theme/design';

type Props = {
  count: number;
  onPress: () => void;
};

export function ResignedEmployeesGateRow({ count, onPress }: Props) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <SurfaceCard style={styles.card}>
        <View style={styles.row}>
          <View style={styles.textBlock}>
            <Text style={styles.title}>퇴사 직원 보기</Text>
            <Text style={styles.hint}>
              퇴사월 원천세 신고가 끝난 직원 {count}명
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </View>
      </SurfaceCard>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gap,
  },
  textBlock: { flex: 1, gap: 4 },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  chevron: { fontSize: 22, fontWeight: '300', color: colors.textMuted },
});
