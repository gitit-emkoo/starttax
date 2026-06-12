import { StyleSheet, Text, View } from 'react-native';
import type { TransactionStatus } from '@/api/types';
import { TRANSACTION_STATUS_LABEL } from '@/constants/transactionStatus';

interface Props {
  status: TransactionStatus;
}

export function StatusBadge({ status }: Props) {
  return (
    <View style={styles.badge}>
      <Text style={styles.text}>
        {TRANSACTION_STATUS_LABEL[status] ?? status}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#e8f0fe',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  text: { fontSize: 12, color: '#1a3a6b', fontWeight: '600' },
});
