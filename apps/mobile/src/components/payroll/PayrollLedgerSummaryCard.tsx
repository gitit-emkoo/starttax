import { StyleSheet, Text, View } from 'react-native';
import type { PayrollSnapshotLine } from '@/api/endpoints/payroll';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { formatMonthLabel } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

type Props = {
  year: number;
  month: number;
  lines: PayrollSnapshotLine[];
};

export function PayrollLedgerSummaryCard({ year, month, lines }: Props) {
  const insuranceLines = lines.filter((line) => line.insuranceEnrolled !== 'NONE');
  const employerTotal = lines.reduce(
    (sum, line) => sum + line.insuranceEmployerTotal,
    0,
  );

  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.cardTitle}>
        {formatMonthLabel(year, month)} 급여대장
      </Text>
      <Text style={styles.hint}>
        4대보험·실지급·회사부담은 원천세 A01과 별도입니다. 급여명세·예수금
        확인용입니다.
      </Text>
      {lines.map((line) => (
        <View key={line.employeeId} style={styles.lineBox}>
          <View style={styles.lineTitleRow}>
            <Text style={styles.lineName}>{line.employeeName}</Text>
            {line.isRepresentative ? (
              <View style={styles.repBadge}>
                <Text style={styles.repBadgeText}>대표</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.lineMeta}>
            총급여 {formatAmount(line.grossSalary)}원
            {line.insuranceEnrolled !== 'NONE'
              ? ` · 4대보험 공제 ${formatAmount(line.insuranceEmployeeTotal)}원`
              : ''}
          </Text>
          {line.insuranceEnrolled !== 'NONE' ? (
            <Text style={styles.lineSubMeta}>
              실지급 {formatAmount(line.netPay)}원 · 회사부담{' '}
              {formatAmount(line.insuranceEmployerTotal)}원
            </Text>
          ) : (
            <Text style={styles.lineSubMeta}>
              실지급 {formatAmount(line.netPay)}원 (4대보험 미적용)
            </Text>
          )}
        </View>
      ))}
      {insuranceLines.length > 0 ? (
        <Text style={styles.footnote}>
          회사부담 합계 {formatAmount(employerTotal)}원
        </Text>
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  footnote: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  lineBox: {
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.handle,
  },
  lineName: { fontSize: 15, fontWeight: '600', color: colors.text },
  lineTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  repBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  repBadgeText: { fontSize: 12, fontWeight: '600', color: colors.primary },
  lineMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  lineSubMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
