import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/design';

type Props = {
  monthLabel: string;
};

export function LedgerMonthClosedBanner({ monthLabel }: Props) {
  return (
    <View style={styles.banner}>
      <Text style={styles.title}>마감된 달입니다</Text>
      <Text style={styles.text}>
        {monthLabel} 장부는 마감되어 수정할 수 없습니다. 홈에서 마감을 취소한 뒤
        다시 진행해 주세요.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.warnBg,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.warnText,
    marginBottom: 6,
  },
  text: {
    fontSize: 13,
    color: colors.warnText,
    lineHeight: 18,
  },
});
