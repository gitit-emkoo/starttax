import { Stack } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { colors, spacing } from '@/theme/design';

type Props = {
  title: string;
  description: string;
};

export function FilingPlaceholderScreen({ title, description }: Props) {
  return (
    <>
      <Stack.Screen options={{ title }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{description}</Text>
        <Text style={styles.note}>
          장부·자료는 「자료 업로드」에서 쌓고, 이 화면에서는 신고값·홈택스 입력
          안내만 다룹니다.
        </Text>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.screen, paddingBottom: 40 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: 12 },
  body: { fontSize: 15, color: colors.textSecondary, lineHeight: 22, marginBottom: 16 },
  note: { fontSize: 13, color: colors.textMuted, lineHeight: 20 },
});
