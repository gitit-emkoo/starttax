import { StyleSheet, Text, View } from 'react-native';
import type {
  EmployedIncomeHometaxPayload,
  PaymentStatementFiling,
} from '@/api/endpoints/payment-statement';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { formatYearMonthIso } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

function HometaxRow({
  code,
  label,
  value,
  hint,
  emphasize,
}: {
  code: string;
  label: string;
  value: string;
  hint?: string;
  emphasize?: boolean;
}) {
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
    label === '총급여' ||
    label === '비과세' ||
    label === '과세' ||
    label === '소득세 등' ||
    label === '지방소득세' ||
    label.includes('합계') ||
    label.includes('원천징수')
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
  const setupLines = [
    { code: '·', label: '(지급)명세서 선택', value: payload.formSelection },
    {
      code: '·',
      label: '귀속연도',
      value: payload.taxYearLabel,
      hint: '홈택스 귀속연도 선택',
    },
    {
      code: '·',
      label: '합산 근거',
      value: `FILED 급여대장 ${payload.filedMonthCount}개월`,
    },
  ];

  return (
    <>
      <SurfaceCard style={styles.card}>
        {!filed ? (
          <Text style={styles.sectionPath}>{payload.navPath}</Text>
        ) : null}
        <Text style={styles.cardTitle}>
          {filed ? '홈택스 입력값' : '신고 기본사항'}
        </Text>
        {!filed ? <Text style={styles.hint}>{payload.guideMessage}</Text> : null}
        {setupLines.map((line) => (
          <HometaxRow
            key={`${line.code}-${line.label}`}
            code={line.code}
            label={line.label}
            value={line.value}
            hint={filed ? undefined : line.hint}
            emphasize={line.label.includes('명세서')}
          />
        ))}
        <HometaxRow
          code="·"
          label="제출 시기(참고)"
          value={payload.filingDueLabel}
          hint={filed ? undefined : formatYearMonthIso(filing.filingYear, filing.filingMonth)}
        />
        {!filed ? (
          <Text style={styles.actionHint}>
            신고 시즌에 홈택스에서 근로자별·합계 칸에 아래 값을 입력하세요.
          </Text>
        ) : null}
      </SurfaceCard>

      {payload.employeeBlocks.map((block, index) => (
        <SurfaceCard key={`${block.payeeName}-${index}`} style={styles.card}>
          <Text style={styles.sectionPath}>
            {filed
              ? `근로자 ${index + 1}`
              : `근로자별 내역 › ${index + 1}번`}
          </Text>
          <Text style={styles.cardTitle}>
            {block.payeeName}
            {block.isRepresentative ? ' (대표)' : ''}
          </Text>
          {block.fields.map((field) => (
            <HometaxRow
              key={`${field.code}-${field.label}`}
              code={field.code}
              label={field.label}
              value={field.value}
              hint={filed ? undefined : field.hint}
              emphasize={isMoneyField(field.label)}
            />
          ))}
        </SurfaceCard>
      ))}

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionPath}>{filed ? '합계' : '합계 확인'}</Text>
        {!filed ? (
          <Text style={styles.hint}>
            홈택스 합계 칸이 아래와 같은지 확인하세요.
          </Text>
        ) : null}
        {payload.summaryLines.map((line) => (
          <HometaxRow
            key={`${line.code}-${line.label}`}
            code={line.code}
            label={line.label}
            value={line.value}
            hint={filed ? undefined : line.hint}
            emphasize={isMoneyField(line.label)}
          />
        ))}
        <HometaxRow
          code="="
          label="총 원천징수(참고)"
          value={`${formatAmount(
            Number(payload.withholdingTax) + Number(payload.totalLocalTax),
          )}원`}
        />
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
  sectionPath: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  actionHint: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginTop: 6,
    lineHeight: 19,
  },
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
