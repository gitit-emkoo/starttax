import { StyleSheet, Text, View } from 'react-native';
import type { VatFilingSummaryData, VatHometaxPayload } from '@/api/endpoints/vat';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { colors, spacing } from '@/theme/design';

function HometaxRow({
  code,
  label,
  supply,
  vat,
  count,
}: {
  code: string;
  label: string;
  supply?: string;
  vat: string;
  count: number;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>
          ({code}) {label}
        </Text>
        <Text style={styles.rowMeta}>
          {count}건
          {supply != null && supply !== '0'
            ? ` · 공급가 ${formatAmount(Number(supply))}원`
            : ''}
        </Text>
      </View>
      <Text style={styles.rowValue}>{formatAmount(Number(vat))}원</Text>
    </View>
  );
}

function formatSignedTax(amount: string): string {
  const n = Number(amount);
  if (n < 0) {
    return `△${formatAmount(Math.abs(n))}원`;
  }
  return `${formatAmount(n)}원`;
}

type Props = {
  summary: VatFilingSummaryData;
  payload: VatHometaxPayload;
};

export function VatHometaxReadyCard({ summary, payload }: Props) {
  const amounts = payload.summary;

  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.title}>홈택스 별지 제21호 입력값</Text>
      <Text style={styles.subtitle}>{summary.filing.displayLabel}</Text>
      <Text style={styles.period}>
        {summary.filing.filingDueGuide ??
          `과세 ${summary.filing.periodRangeLabel ?? ''}`}
      </Text>

      {payload.lines.map((line) => (
        <HometaxRow
          key={line.code}
          code={line.code}
          label={line.label}
          supply={line.supplyAmount}
          vat={line.vatAmount}
          count={line.transactionCount}
        />
      ))}

      <View style={styles.divider} />

      <HometaxRow
        code="㉮"
        label="매출세액"
        vat={amounts.outputVatTotal}
        count={0}
      />
      <HometaxRow
        code="㉯"
        label="매입세액"
        vat={amounts.inputVatDeductible}
        count={0}
      />
      <View style={styles.netRow}>
        <Text style={styles.netLabel}>㉰ 납부(환급)세액</Text>
        <Text style={styles.netValue}>
          {formatSignedTax(amounts.primaryNetVat)}
        </Text>
      </View>
      {Number(amounts.provisionalFilingPaidTax) > 0 ||
      Number(amounts.provisionalAssessmentTax) > 0 ? (
        <>
          <HometaxRow
            code="23"
            label="예정신고 납부세액"
            vat={amounts.provisionalFilingPaidTax}
            count={0}
          />
          {Number(amounts.provisionalAssessmentTax) > 0 ? (
            <HometaxRow
              code="24"
              label="예정고지세액"
              vat={amounts.provisionalAssessmentTax}
              count={0}
            />
          ) : null}
        </>
      ) : null}
      <View style={styles.netRow}>
        <Text style={styles.netLabel}>(30) 최종 납부세액</Text>
        <Text style={[styles.netValue, styles.finalValue]}>
          {formatSignedTax(amounts.finalPayableVat)}
        </Text>
      </View>

      {payload.footnotes.map((note) => (
        <Text key={note} style={styles.footnote}>
          ※ {note}
        </Text>
      ))}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.gap },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  period: { fontSize: 13, color: colors.textSecondary, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.gap,
    paddingVertical: 4,
  },
  rowText: { flex: 1 },
  rowLabel: { fontSize: 14, color: colors.text },
  rowMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  rowValue: { fontSize: 14, fontWeight: '600', color: colors.text },
  divider: {
    height: 8,
    marginVertical: 8,
  },
  netRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  netLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  netValue: { fontSize: 16, fontWeight: '700', color: colors.text },
  finalValue: { color: colors.primary },
  footnote: { fontSize: 12, color: colors.textSecondary, lineHeight: 18 },
});
