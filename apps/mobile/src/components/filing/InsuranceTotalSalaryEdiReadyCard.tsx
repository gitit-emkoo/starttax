import { StyleSheet, Text, View } from 'react-native';
import type {
  InsuranceTotalSalaryEdiFieldLine,
  InsuranceTotalSalaryEdiPayload,
  InsuranceTotalSalaryFiling,
} from '@/api/endpoints/insurance-total-salary';
import { SurfaceCard } from '@/components/SurfaceCard';
import { colors, spacing } from '@/theme/design';

function EdiRow({
  code,
  label,
  value,
  hint,
  emphasize,
}: InsuranceTotalSalaryEdiFieldLine & { emphasize?: boolean }) {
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
    label.includes('보수') ||
    label.includes('총액') ||
    label.includes('합계')
  );
}

function isInstructionOnlyField(
  field: InsuranceTotalSalaryEdiFieldLine,
  filed: boolean,
): boolean {
  if (!filed) return false;
  return (
    field.label.includes('등록번호') ||
    field.value.includes('EDI에서')
  );
}

type Props = {
  filing: InsuranceTotalSalaryFiling;
  payload: InsuranceTotalSalaryEdiPayload;
  filed?: boolean;
};

export function InsuranceTotalSalaryEdiReadyCard({
  filing,
  payload,
  filed = false,
}: Props) {
  const setupLines =
    payload.setupLines.length > 0
      ? payload.setupLines
      : [
          { code: '/', label: '보수총액신고', value: payload.formSelection },
          { code: '/', label: '보험년도', value: payload.fiscalYearLabel },
        ];

  return (
    <>
      <SurfaceCard style={styles.card}>
        <Text style={styles.cardTitle}>
          {filed ? 'EDI 입력값' : payload.fiscalYearLabel}
        </Text>
        {!filed ? (
          <Text style={styles.hint}>{payload.guideMessage}</Text>
        ) : null}
        {setupLines.map((line) => (
          <EdiRow
            key={`${line.code}-${line.label}`}
            {...line}
            emphasize={line.label.includes('보수총액신고')}
          />
        ))}
        {!filed ? (
          <Text style={styles.meta}>
            제출 시기 {payload.filingDueLabel} / FILED{' '}
            {payload.filedMonthCount}개월 합산
          </Text>
        ) : (
          <Text style={styles.meta}>
            신고 완료 / {filing.filedAt?.slice(0, 10) ?? '—'}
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
              <EdiRow
                key={`${field.code}-${field.label}`}
                {...field}
                emphasize={isMoneyField(field.label)}
              />
            ))}
        </SurfaceCard>
      ))}

      <SurfaceCard style={styles.card}>
        <Text style={styles.cardTitle}>일용·합계</Text>
        {payload.summaryLines.map((line) => (
          <EdiRow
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
