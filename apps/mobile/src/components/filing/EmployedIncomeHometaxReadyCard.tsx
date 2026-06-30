import { StyleSheet, Text, View } from 'react-native';
import type {
  EmployedIncomeHometaxPayload,
  PaymentStatementFiling,
  PaymentStatementHometaxFieldLine,
} from '@/api/endpoints/payment-statement';
import { SurfaceCard } from '@/components/SurfaceCard';
import { colors, spacing } from '@/theme/design';

function HometaxRow({
  code,
  label,
  value,
  hint,
  emphasize,
}: PaymentStatementHometaxFieldLine & { emphasize?: boolean }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>
          {code} {label}
        </Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      <Text style={[styles.rowValue, emphasize && styles.rowValueEmphasis]}>
        {value}
      </Text>
    </View>
  );
}

function isMoneyField(label: string): boolean {
  return (
    label.includes('급여') ||
    label.includes('비과세') ||
    label.includes('소득세') ||
    label.includes('지방') ||
    label.includes('차가감') ||
    label.includes('합계')
  );
}

function isInstructionOnlyField(
  field: PaymentStatementHometaxFieldLine,
  filed: boolean,
): boolean {
  if (!filed) return false;
  return (
    field.label === '주민등록번호' ||
    field.label === '연말정산구분' ||
    field.value.includes('홈택스')
  );
}

type Props = {
  filing: PaymentStatementFiling;
  payload: EmployedIncomeHometaxPayload;
  filed?: boolean;
};

export function EmployedIncomeHometaxReadyCard({
  filing,
  payload,
  filed = false,
}: Props) {
  const setupLines =
    payload.setupLines.length > 0
      ? payload.setupLines
      : [
          {
            code: '·',
            label: '(지급)명세서',
            value: payload.formSelection,
          },
          { code: '·', label: '귀속년도', value: payload.taxYearLabel },
        ];

  return (
    <>
      <SurfaceCard style={styles.card}>
        <Text style={styles.cardTitle}>
          {filed ? '홈택스 입력값' : payload.taxYearLabel}
        </Text>
        {!filed ? (
          <Text style={styles.hint}>{payload.guideMessage}</Text>
        ) : null}
        {setupLines.map((line) => (
          <HometaxRow
            key={`${line.code}-${line.label}`}
            {...line}
            emphasize={line.label.includes('명세서')}
          />
        ))}
        {!filed ? (
          <Text style={styles.meta}>
            제출 시기 {payload.filingDueLabel} · FILED{' '}
            {payload.filedMonthCount}개월 합산
          </Text>
        ) : (
          <Text style={styles.meta}>
            신고 완료 · {filing.filedAt?.slice(0, 10) ?? '—'}
          </Text>
        )}
      </SurfaceCard>

      {payload.employeeBlocks.map((block, index) => (
        <SurfaceCard key={`${block.payeeName}-${index}`} style={styles.card}>
          <Text style={styles.cardTitle}>
            {block.payeeName}
            {block.isRepresentative ? ' (대표)' : ''}
          </Text>
          {!filed ? (
            <Text style={styles.meta}>FILED {block.monthCount}개월 합산</Text>
          ) : null}
          {block.fields
            .filter((field) => !isInstructionOnlyField(field, filed))
            .map((field) => (
              <HometaxRow
                key={`${field.code}-${field.label}`}
                {...field}
                emphasize={isMoneyField(field.label)}
              />
            ))}
        </SurfaceCard>
      ))}

      <SurfaceCard style={styles.card}>
        <Text style={styles.cardTitle}>합계</Text>
        {payload.summaryLines.map((line) => (
          <HometaxRow
            key={`${line.code}-${line.label}`}
            {...line}
            emphasize={isMoneyField(line.label)}
          />
        ))}
      </SurfaceCard>

      {!filed
        ? payload.footnotes.map((note) => (
            <Text key={note} style={styles.footnote}>
              ※ {note}
            </Text>
          ))
        : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  hint: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  meta: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  footnote: { fontSize: 12, color: colors.textSecondary, lineHeight: 18 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.gap,
    paddingVertical: 6,
  },
  rowText: { flex: 1 },
  rowLabel: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  rowHint: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
    lineHeight: 17,
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'right',
  },
  rowValueEmphasis: { color: colors.primary, fontWeight: '700' },
});
