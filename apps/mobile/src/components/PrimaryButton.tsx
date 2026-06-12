import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, radius } from '@/theme/design';

interface Props extends Omit<PressableProps, 'style'> {
  title: string;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  style?: StyleProp<ViewStyle>;
}

export function PrimaryButton({
  title,
  loading,
  disabled,
  variant = 'primary',
  style,
  ...rest
}: Props) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.btn,
        variant === 'primary' && styles.primary,
        variant === 'primary' && pressed && !isDisabled && styles.primaryPressed,
        variant === 'secondary' && styles.secondary,
        variant === 'secondary' && pressed && !isDisabled && styles.secondaryPressed,
        variant === 'danger' && styles.danger,
        variant === 'danger' && pressed && !isDisabled && styles.dangerPressed,
        isDisabled && styles.disabled,
        style,
      ]}
      android_ripple={
        isDisabled
          ? undefined
          : {
              color:
                variant === 'primary' || variant === 'danger'
                  ? 'rgba(255,255,255,0.25)'
                  : 'rgba(37,99,235,0.2)',
            }
      }
      disabled={isDisabled}
      {...rest}
    >
      {({ pressed }) =>
        loading ? (
          <ActivityIndicator
            color={variant === 'secondary' ? colors.primary : colors.surface}
          />
        ) : (
          <Text
            style={[
              styles.label,
              variant === 'secondary' && styles.secondaryLabel,
              variant === 'secondary' &&
                pressed &&
                !isDisabled &&
                styles.secondaryLabelPressed,
              (variant === 'primary' || variant === 'danger') &&
                pressed &&
                !isDisabled &&
                styles.labelPressed,
            ]}
          >
            {title}
          </Text>
        )
      }
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    borderRadius: radius.button,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    marginVertical: 6,
  },
  primary: { backgroundColor: colors.primary },
  primaryPressed: {
    backgroundColor: colors.primary,
    opacity: 0.88,
    transform: [{ scale: 0.98 }],
  },
  secondary: { backgroundColor: colors.background },
  secondaryPressed: { backgroundColor: colors.primarySoft },
  danger: { backgroundColor: colors.danger },
  dangerPressed: {
    backgroundColor: colors.danger,
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  disabled: { opacity: 0.5 },
  label: { color: colors.surface, fontSize: 16, fontWeight: '700' },
  labelPressed: { opacity: 0.95 },
  secondaryLabel: { color: colors.text, fontWeight: '600' },
  secondaryLabelPressed: { color: colors.primary },
});
