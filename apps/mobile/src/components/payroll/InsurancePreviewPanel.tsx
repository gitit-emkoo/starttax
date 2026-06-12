import { StyleSheet, Text, View } from 'react-native';
import type { InsurancePreviewData } from '@/api/endpoints/payroll';
import { formatAmount } from '@/lib/format';
import { colors } from '@/theme/design';

type Props = {
  preview: InsurancePreviewData;
};

function Row({ label, amount }: { label: string; amount: number }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowAmount}>{formatAmount(amount)}원</Text>
    </View>
  );
}

export function InsurancePreviewPanel({ preview }: Props) {
  const isEmployee = preview.insuranceEnrolled === 'EMPLOYEE';

  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>4대보험 (기본급 기준 자동 계산)</Text>
      <Text style={styles.panelMeta}>
        보수월액 {formatAmount(preview.insuranceBaseSalary)}원 · 요율{' '}
        {preview.insuranceRateVersion}
      </Text>

      <Text style={styles.sectionLabel}>직원 부담 (급여 공제)</Text>
      <Row label="국민연금" amount={preview.nationalPensionEmployee} />
      <Row label="건강보험" amount={preview.healthInsuranceEmployee} />
      <Row label="장기요양" amount={preview.longTermCareEmployee} />
      {isEmployee ? (
        <Row label="고용보험" amount={preview.employmentInsuranceEmployee} />
      ) : null}
      <Row label="공제 합계" amount={preview.insuranceEmployeeTotal} />

      <Text style={styles.sectionLabel}>회사 부담</Text>
      <Row label="국민연금" amount={preview.nationalPensionEmployer} />
      <Row label="건강보험" amount={preview.healthInsuranceEmployer} />
      <Row label="장기요양" amount={preview.longTermCareEmployer} />
      {isEmployee ? (
        <>
          <Row label="고용보험" amount={preview.employmentInsuranceEmployer} />
          <Row label="산재보험" amount={preview.workersCompEmployer} />
        </>
      ) : null}
      <Row label="회사부담 합계" amount={preview.insuranceEmployerTotal} />

      <View style={styles.summaryBox}>
        <Text style={styles.summaryLine}>
          실지급 예상 {formatAmount(preview.netPay)}원
        </Text>
        <Text style={styles.summarySub}>
          (기본급 − 4대보험 공제 − 원천세 {formatAmount(preview.withholdingTax)}
          원 · 지방 {formatAmount(preview.localTax)}원)
        </Text>
      </View>

      <Text style={styles.footnote}>
        건강보험 정산 등 공단 고지와 다르면 항목을 수정하세요. 이번 신고월에만
        반영되며, 기본급·가입 설정은 그대로입니다.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: 4,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  panelTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  panelMeta: { fontSize: 12, color: colors.textMuted, marginBottom: 6 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 8,
    marginBottom: 2,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  rowLabel: { fontSize: 13, color: colors.textSecondary },
  rowAmount: { fontSize: 13, fontWeight: '600', color: colors.text },
  summaryBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.handle,
    gap: 2,
  },
  summaryLine: { fontSize: 14, fontWeight: '700', color: colors.primary },
  summarySub: { fontSize: 11, color: colors.textMuted, lineHeight: 16 },
  footnote: { fontSize: 11, color: colors.textMuted, lineHeight: 16, marginTop: 8 },
});
