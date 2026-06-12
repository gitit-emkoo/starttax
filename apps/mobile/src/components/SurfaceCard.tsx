import { StyleSheet, View, type ViewProps } from 'react-native';
import { colors, shadow, spacing } from '@/theme/design';

type Props = ViewProps & {
  compact?: boolean;
};

export function SurfaceCard({ style, compact, children, ...rest }: Props) {
  return (
    <View
      style={[styles.card, compact && styles.compact, style]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: spacing.card,
    ...shadow.card,
  },
  compact: {
    padding: 16,
    borderRadius: 20,
  },
});
