import { StyleSheet, Text, View } from 'react-native';
import type {
  PaymentStatementFiling,
  PaymentStatementHometaxPayload,
} from '@/api/endpoints/payment-statement';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { normalizePaymentStatementHometaxPayload } from '@/lib/payment-statement-hometax-payload';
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
    label === '지급액' ||
    label === '소득세' ||
    label === '지방소득세' ||
    label === '계' ||
    label.includes('총 지급') ||
    label.includes('원천징수')
  );
}

type Props = {
  filing: PaymentStatementFiling;
  payload: PaymentStatementHometaxPayload;
  /** 신고 완료 후 — 입력 안내·각주만 숨기고 값은 유지 */
  filed?: boolean;
};

function isInstructionOnlyField(
  field: { label: string; value: string },
  filed: boolean,
): boolean {
  if (!filed) return false;
  if (field.label === '업종구분' || field.label === '내/외국인') return true;
  return (
    field.value.includes('홈택스') ||
    field.value.includes('앱에 없음')
  );
}

export function SimpleBusinessIncomeHometaxReadyCard({
  filing,
  payload,
  filed = false,
}: Props) {
  const view = normalizePaymentStatementHometaxPayload(filing, payload);
  const setupLines =
    view.setupLines.length > 0
      ? view.setupLines
      : [
          {
            code: '·',
            label: '(지급)명세서 선택',
            value: view.formSelection,
          },
          { code: '·', label: '제출구분', value: '정기신고' },
          {
            code: '·',
            label: '지급연도-지급월',
            value: `${view.paymentYear}년 ${String(view.paymentMonth).padStart(2, '0')}월`,
          },
        ];

  return (
    <>
      <SurfaceCard style={styles.card}>
        {!filed ? (
          <Text style={styles.sectionPath}>{view.navPath}</Text>
        ) : null}
        <Text style={styles.cardTitle}>
          {filed ? '홈택스 입력값' : '사업자 기본사항 입력'}
        </Text>
        {!filed ? <Text style={styles.hint}>{view.guideMessage}</Text> : null}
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
          label="제출 연월(참고)"
          value={formatYearMonthIso(filing.filingYear, filing.filingMonth)}
          hint={filed ? undefined : '이번 달 신고·제출'}
        />
        {!filed ? (
          <Text style={styles.actionHint}>
            「상세내역 작성하기」 → 「소득자 인적사항 및 소득 내역」에 아래
            값을 입력하세요.
          </Text>
        ) : null}
      </SurfaceCard>

      {view.payeeBlocks.map((block, index) => (
        <SurfaceCard key={`${block.payeeName}-${index}`} style={styles.card}>
          <Text style={styles.sectionPath}>
            {filed
              ? `수취인 ${index + 1}`
              : `소득자 인적사항 및 소득 내역 › ${index + 1}번`}
          </Text>
          <Text style={styles.cardTitle}>{block.payeeName}</Text>
          {(block.fields ?? [])
            .filter((field) => !isInstructionOnlyField(field, filed))
            .map((field) => (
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
        <Text style={styles.sectionPath}>
          {filed ? '합계' : '상세내역 목록 하단'}
        </Text>
        {!filed ? (
          <Text style={styles.cardTitle}>합계 확인</Text>
        ) : null}
        {!filed ? (
          <Text style={styles.hint}>
            등록 후 목록 아래 총 인원·총 지급액이 아래와 같은지 확인하세요.
          </Text>
        ) : null}
        {view.summaryLines.map((line) => (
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
          label="실지급(참고)"
          value={`${formatAmount(
            Number(view.totalPayment) - Number(view.withholdingTax),
          )}원`}
        />
      </SurfaceCard>

      {!filed
        ? view.footnotes.map((note) => (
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
