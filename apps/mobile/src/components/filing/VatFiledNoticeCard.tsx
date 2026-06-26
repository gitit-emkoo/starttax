import { StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { colors, spacing } from '@/theme/design';

type Props = {
  displayLabel?: string | null;
  showSmokeReset?: boolean;
  smokeResetLoading?: boolean;
  onSmokeReset?: () => void;
};

export function VatFiledNoticeCard({
  displayLabel,
  showSmokeReset,
  smokeResetLoading,
  onSmokeReset,
}: Props) {
  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.title}>이미 신고 완료된 기간입니다</Text>
      {displayLabel ? (
        <Text style={styles.period}>{displayLabel}</Text>
      ) : null}
      <Text style={styles.body}>
        아래는 신고 완료 시점의 홈택스 입력값입니다. 세금계산서·장부를 고쳐야 한다면
        수정신고가 필요할 수 있습니다. 앱에서는 수정신고 신고값을 제공하지 않습니다.
        세무사·세무 전문가에게 문의해 주세요.
      </Text>
      {showSmokeReset && onSmokeReset ? (
        <View style={styles.smokeBlock}>
          <Text style={styles.smokeHint}>
            스모크 테스트 — 신고 완료를 되돌리고 집계·확정 플로우를 다시 검증합니다.
          </Text>
          <PrimaryButton
            title="스모크 리셋 (개발용)"
            variant="secondary"
            loading={smokeResetLoading}
            onPress={onSmokeReset}
          />
        </View>
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.gap },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  period: { fontSize: 13, color: colors.textSecondary },
  body: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  smokeBlock: { gap: spacing.gap, marginTop: 4 },
  smokeHint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
});
