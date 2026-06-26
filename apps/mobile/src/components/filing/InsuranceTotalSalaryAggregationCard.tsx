import { StyleSheet, Text, View } from 'react-native';
import type { InsuranceTotalSalaryAggregation } from '@/api/endpoints/insurance-total-salary';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { colors } from '@/theme/design';

type Props = {
  aggregation: InsuranceTotalSalaryAggregation;
  filed?: boolean;
};

export function InsuranceTotalSalaryAggregationCard({
  aggregation,
  filed,
}: Props) {
  const { totals } = aggregation;

  return (
    <>
      {!filed ? (
        <SurfaceCard compact style={styles.metaCard}>
          <Text style={styles.metaText}>
            FILED {aggregation.filedMonths.length}개월
            {aggregation.missingMonths.length > 0
              ? ` · 미발행 ${aggregation.missingMonths.join(', ')}월`
              : ''}
          </Text>
        </SurfaceCard>
      ) : null}

      {aggregation.employees.map((row) => (
        <SurfaceCard key={row.employeeId}>
          <Text style={styles.name}>
            {row.payeeName}
            {row.isTerminated ? ' · 퇴사' : ''}
          </Text>
          <Text style={styles.meta}>
            {row.monthCount}개월 · 연간 보수{' '}
            {formatAmount(row.annualGrossSalary)}원
          </Text>
        </SurfaceCard>
      ))}

      <SurfaceCard>
        <Text style={styles.summaryTitle}>연간 합계</Text>
        <Text style={styles.summaryRow}>
          근로자 {totals.employeeCount}명 · 보수총액{' '}
          {formatAmount(totals.totalSalary)}원
        </Text>
        {!filed ? (
          <Text style={styles.summaryHint}>
            일용·월 60시간 미만 합계는 MVP에서 0원으로 표시합니다.
          </Text>
        ) : null}
      </SurfaceCard>
    </>
  );
}

const styles = StyleSheet.create({
  metaCard: { backgroundColor: colors.background },
  metaText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  summaryTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 8,
  },
  summaryRow: { fontSize: 14, color: colors.text, marginBottom: 4 },
  summaryHint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
});
