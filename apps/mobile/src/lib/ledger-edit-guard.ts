import { Alert } from 'react-native';

export function alertLedgerMonthClosed(month: number): void {
  Alert.alert(
    '마감된 달입니다',
    `${month}월 장부가 마감되었습니다.\n수정하려면 홈에서 마감을 먼저 취소해 주세요.`,
  );
}
