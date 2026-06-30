import type { ViewStyle } from 'react-native';

/** `.cursorrules.txt` UI Component Minimalism & Shape Rules */
export const colors = {
  background: '#F2F4F6',
  surface: '#FFFFFF',
  primary: '#3182F6',
  primarySoft: '#E8F3FF',
  accent: '#7C5CF6',
  accentSoft: '#F0EBFF',
  text: '#191F28',
  textSecondary: '#4E5968',
  textMuted: '#8B95A1',
  handle: '#E5E8EB',
  danger: '#F04452',
  success: '#2BA641',
  warnBg: '#FFF4E6',
  warnText: '#B45309',
  okBg: '#E8F9EB',
  okText: '#15803d',
  progressBg: '#E8F3FF',
  progressText: '#1d4ed8',
  dim: 'rgba(0, 0, 0, 0.4)',
} as const;

export const radius = {
  card: 24,
  button: 16,
  badge: 8,
  handle: 2,
} as const;

export const spacing = {
  screen: 20,
  card: 24,
  gap: 12,
} as const;

export const shadow = {
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 10,
    elevation: 1,
  } satisfies ViewStyle,
};

export const surfaceCardStyle: ViewStyle = {
  backgroundColor: colors.surface,
  borderRadius: radius.card,
  padding: spacing.card,
  ...shadow.card,
};

export const primaryButtonStyle: ViewStyle = {
  backgroundColor: colors.primary,
  borderRadius: radius.button,
  height: 56,
  alignItems: 'center',
  justifyContent: 'center',
  paddingHorizontal: 20,
};

export const secondaryButtonStyle: ViewStyle = {
  backgroundColor: colors.background,
  borderRadius: radius.button,
  minHeight: 56,
  alignItems: 'center',
  justifyContent: 'center',
  paddingHorizontal: 20,
  paddingVertical: 14,
};
