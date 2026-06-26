import { StyleSheet, Text, View } from 'react-native';
import type { VatProvisionalAssessmentGuide } from '@/api/endpoints/vat';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { colors, spacing } from '@/theme/design';

type Props = {
  guide: VatProvisionalAssessmentGuide;
  filingDueGuide?: string | null;
  dueDateLabel?: string | null;
  reasons: string[];
};

export function VatProvisionalNoticeCard({
  guide,
  filingDueGuide,
  dueDateLabel,
  reasons,
}: Props) {
  const isPay = guide.mode === 'PAY';
  const isWaived = guide.mode === 'WAIVED';

  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.title}>
        {isWaived ? '예정고지 — 이번엔 납부 없음' : '예정고지 납부 안내'}
      </Text>
      {filingDueGuide ? (
        <Text style={styles.periodGuide}>{filingDueGuide}</Text>
      ) : null}
      {dueDateLabel && isPay ? (
        <Text style={styles.periodGuide}>납부 기한 {dueDateLabel} (법정일, 연장 전)</Text>
      ) : null}

      {isPay && guide.suggestedNoticeTax != null && guide.suggestedNoticeTax > 0 ? (
        <View style={styles.amountBlock}>
          <Text style={styles.amountLabel}>참고 추정액 (고지서가 정확합니다)</Text>
          <Text style={styles.amountValue}>
            {formatAmount(guide.suggestedNoticeTax)}원
          </Text>
          <Text style={styles.amountHint}>
            직전 확정 납부세액의 50% — 국세청·우편 고지서와 반드시 대조하세요.
          </Text>
        </View>
      ) : null}

      {isWaived ? (
        <Text style={styles.waivedLead}>
          고지 세액이 50만 원 미만이면 징수하지 않을 수 있습니다. 이번 2기 예정(또는
          1기 예정)은 별지 신고 없이 다음 확정 신고를 준비해 주세요.
        </Text>
      ) : null}

      {reasons.map((reason) => (
        <Text key={reason} style={styles.reason}>
          · {reason}
        </Text>
      ))}

      <Text style={styles.footer}>
        이 기간 거래(통장·카드·온라인몰)는 홈 「월 마감」에서 정리합니다. 부가세
        집계는 확정 신고(7월·1월)에서 진행합니다.
      </Text>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.gap },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  periodGuide: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  amountBlock: {
    gap: 4,
    paddingVertical: 8,
  },
  amountLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '600' },
  amountValue: { fontSize: 22, fontWeight: '700', color: colors.primary },
  amountHint: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  waivedLead: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    lineHeight: 20,
  },
  reason: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  footer: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
    marginTop: 4,
  },
});
