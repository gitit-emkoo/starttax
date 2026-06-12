import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatAmount } from '@/lib/format';

interface Props {
  displayName: string;
  amount: number;
  subCount: number;
  onPress: () => void;
}

export function ExpenseAccountCard({
  displayName,
  amount,
  subCount,
  onPress,
}: Props) {
  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.row}>
        <Text style={styles.title}>{displayName}</Text>
        <Text style={styles.amount}>{formatAmount(amount)}원</Text>
      </View>
      {subCount > 1 ? (
        <Text style={styles.hint}>소분류 {subCount}개 · 탭하여 상세</Text>
      ) : (
        <Text style={styles.hint}>탭하여 상세</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 14,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { fontSize: 16, fontWeight: '600', color: '#0f172a', flex: 1 },
  amount: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  hint: { fontSize: 12, color: '#64748b', marginTop: 6 },
});
