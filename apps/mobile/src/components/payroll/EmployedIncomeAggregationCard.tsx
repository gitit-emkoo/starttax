import { StyleSheet, Text, View } from 'react-native';
import type { EmployedIncomeAggregation } from '@/api/endpoints/payment-statement';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatEmployedEmployeeMeta } from '@/lib/employed-payment-display';
import { formatAmount } from '@/lib/format';
import { colors } from '@/theme/design';

type Props = {
  aggregation: EmployedIncomeAggregation;
  filed?: boolean;
};

export function EmployedIncomeAggregationCard({ aggregation, filed }: Props) {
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
          <Text style={styles.name}>{row.payeeName}</Text>
          <Text style={styles.meta}>{formatEmployedEmployeeMeta(row)}</Text>
          {!filed ? (
            <Text style={styles.detail}>
              비과세 {formatAmount(row.nonTaxableAmount)}원 · 과세{' '}
              {formatAmount(row.taxableSalary)}원
            </Text>
          ) : null}
        </SurfaceCard>
      ))}

      <SurfaceCard>
        <Text style={styles.summaryTitle}>연간 합계</Text>
        <Text style={styles.summaryRow}>
          근로자 {totals.employeeCount}명 · 총급여{' '}
          {formatAmount(totals.grossSalary)}원
        </Text>
        <Text style={styles.summaryRow}>
          원천징수{' '}
          {formatAmount(totals.withholdingTax + totals.localTax)}원
        </Text>
      </SurfaceCard>
    </>
  );
}

const styles = StyleSheet.create({
  metaCard: { backgroundColor: colors.background },
  metaText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  detail: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  summaryTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 8,
  },
  summaryRow: { fontSize: 14, color: colors.text, marginBottom: 4 },
});
