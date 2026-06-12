import { StyleSheet, Text, View } from 'react-native';
import type { PayrollSnapshotLine } from '@/api/endpoints/payroll';
import type {
  HometaxBreakdown,
  HometaxIncomeBlock,
  WithholdingTaxFilingData,
} from '@/api/endpoints/withholding';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { normalizeHometaxBreakdown } from '@/lib/hometax-breakdown';
import { formatYearMonthIso, nextCalendarMonth } from '@/lib/month';
import { colors, spacing } from '@/theme/design';

function HometaxRow({
  code,
  label,
  value,
  emphasize,
}: {
  code: string;
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>
        {code} {label}
      </Text>
      <Text style={[styles.rowValue, emphasize && styles.rowValueEmphasis]}>
        {value}
      </Text>
    </View>
  );
}

function derivePaymentMonthLabel(
  lines: PayrollSnapshotLine[],
  year: number,
  month: number,
): string {
  const fallback = formatYearMonthIso(year, month);
  if (lines.length === 0) {
    return fallback;
  }

  const dated = lines
    .map((line) => line.paymentDate)
    .filter((d): d is string => d != null);
  if (dated.length === lines.length) {
    return dated[0]!.slice(0, 7);
  }

  const allUnpaid = lines.every(
    (line) => line.paymentStatus === 'ACCRUED_UNPAID',
  );
  if (allUnpaid) {
    return `${fallback} (미지급)`;
  }

  return fallback;
}

function formatHometaxTaxAmount(amount: number): string {
  if (amount < 0) {
    return `△${formatAmount(Math.abs(amount))}원`;
  }
  return `${formatAmount(amount)}원`;
}

function NationalTaxRows({
  block,
  emphasizeNet,
  showZeroRefundOffset,
}: {
  block: HometaxIncomeBlock;
  emphasizeNet?: boolean;
  showZeroRefundOffset?: boolean;
}) {
  const refundOffset = block.monthlyRefundOffset ?? 0;
  const showRefund =
    refundOffset > 0 || (showZeroRefundOffset && refundOffset === 0);

  return (
    <>
      <HometaxRow
        code="(6)"
        label="징수세액 소득세 등"
        value={formatHometaxTaxAmount(block.withholdingTax)}
        emphasize={block.withholdingTax !== 0}
      />
      <HometaxRow code="(7)" label="징수세액 농어촌특별세" value="0원" />
      <HometaxRow code="(8)" label="징수세액 가산세" value="0원" />
      {showRefund ? (
        <HometaxRow
          code="(9)"
          label="당월조정환급세액"
          value={`${formatAmount(refundOffset)}원`}
          emphasize={refundOffset > 0}
        />
      ) : null}
      <HometaxRow
        code="(10)"
        label="납부세액 소득세 등"
        value={formatHometaxTaxAmount(block.netTax ?? block.withholdingTax)}
        emphasize={emphasizeNet}
      />
      <HometaxRow code="(11)" label="납부세액 농어촌특별세" value="0원" />
    </>
  );
}

function LocalTaxRows({ block }: { block: HometaxIncomeBlock }) {
  const localRefund = block.localMonthlyRefundOffset ?? 0;
  const localNet = block.localNetTax ?? block.localTax;

  return (
    <>
      <HometaxRow
        code="·"
        label="지방 (6) 징수"
        value={formatHometaxTaxAmount(block.localTax)}
      />
      {localRefund > 0 ? (
        <HometaxRow
          code="·"
          label="지방 (9) 당월조정환급"
          value={`${formatAmount(localRefund)}원`}
        />
      ) : null}
      <HometaxRow
        code="·"
        label="지방 (10) 납부"
        value={formatHometaxTaxAmount(localNet)}
      />
    </>
  );
}

type Props = {
  filing: WithholdingTaxFilingData;
  snapshotLines: PayrollSnapshotLine[];
};

function A02Block({ breakdown }: { breakdown: HometaxBreakdown }) {
  const { a02 } = breakdown;
  if (a02.employeeCount === 0) {
    return null;
  }

  return (
    <>
      <SurfaceCard style={styles.card}>
        <Text style={styles.cardTitle}>A02 중도퇴사</Text>
        <Text style={styles.hint}>
          이번 달 퇴사한 직원의 연간 누적 지급·정산 조정분입니다. A01과
          퇴사자 정보가 겹치는 것이 정상이며, A02가 A01 세액을 조정합니다.
        </Text>
        <HometaxRow
          code="(4)"
          label="소득지급 인원"
          value={`${a02.employeeCount}명`}
        />
        <HometaxRow
          code="(5)"
          label="소득지급 총지급액 (YTD)"
          value={`${formatAmount(a02.totalGross)}원`}
        />
        <NationalTaxRows block={a02} showZeroRefundOffset />
        <LocalTaxRows block={a02} />
      </SurfaceCard>

      {a02.lines.length > 0 ? (
        <SurfaceCard style={styles.card}>
          <Text style={styles.cardTitle}>A02 계산 근거 (퇴사자)</Text>
          {a02.lines.map((line) => (
            <View key={line.employeeId} style={styles.lineBox}>
              <Text style={styles.lineName}>{line.employeeName}</Text>
              <Text style={styles.lineMeta}>
                YTD 총지급 {formatAmount(line.ytdGross)}원 · YTD 과세{' '}
                {formatAmount(line.ytdTaxable)}원
              </Text>
              <Text style={styles.lineMeta}>
                기납부 {formatAmount(line.ytdWithheld)}원 → 결정{' '}
                {formatAmount(line.determinedTax)}원 · 조정{' '}
                {formatHometaxTaxAmount(line.adjustmentTax)}
              </Text>
            </View>
          ))}
        </SurfaceCard>
      ) : null}
    </>
  );
}

function A10Block({ breakdown }: { breakdown: HometaxBreakdown }) {
  const { a01, a02, a10, payment } = breakdown;
  const hasA02 = a02.employeeCount > 0;
  const hasRefund =
    payment.generalRefundTax > 0 || payment.generalRefundLocalTax > 0;

  if (!hasA02) {
    return null;
  }

  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.cardTitle}>A10 가감계</Text>
      <Text style={styles.hint}>
        홈택스 A10은 A01·A02 입력 후 자동 합산됩니다. 아래는 행별 (10)
        합계와 동일한 값입니다.
      </Text>
      <NationalTaxRows block={a10} emphasizeNet />
      <LocalTaxRows block={a10} />
      <Text style={styles.subsectionTitle}>행별 (10) 합산</Text>
      <HometaxRow
        code="A01"
        label="(10) 납부세액"
        value={formatHometaxTaxAmount(a01.netTax)}
      />
      <HometaxRow
        code="A02"
        label="(10) 납부세액"
        value={formatHometaxTaxAmount(a02.netTax)}
      />
      <HometaxRow
        code="="
        label="A10 (10) 합계"
        value={formatHometaxTaxAmount(a10.netTax)}
        emphasize
      />
      {hasRefund ? (
        <>
          <Text style={styles.subsectionTitle}>환급세액 조정</Text>
          <HometaxRow
            code="(15)"
            label="일반환급세액 소득세"
            value={`${formatAmount(payment.generalRefundTax)}원`}
            emphasize
          />
          {payment.generalRefundLocalTax > 0 ? (
            <HometaxRow
              code="(15)"
              label="일반환급세액 지방소득세"
              value={`${formatAmount(payment.generalRefundLocalTax)}원`}
            />
          ) : null}
        </>
      ) : null}
    </SurfaceCard>
  );
}

export function WithholdingHometaxReadyCard({ filing, snapshotLines }: Props) {
  const breakdown = normalizeHometaxBreakdown(filing);
  const submit = nextCalendarMonth(filing.year, filing.month);
  const paymentLabel = derivePaymentMonthLabel(
    snapshotLines,
    filing.year,
    filing.month,
  );
  const { a01, a10, payment } = breakdown;
  const hasRefund =
    payment.generalRefundTax > 0 || payment.generalRefundLocalTax > 0;
  const a01HasRefundOffset = a01.monthlyRefundOffset > 0;

  return (
    <>
      <SurfaceCard style={styles.card}>
        <Text style={styles.cardTitle}>홈택스 기본사항 (1단계)</Text>
        <Text style={styles.hint}>
          홈택스 「원천세 신고」에서 아래와 같이 선택·입력하세요.
        </Text>
        <HometaxRow
          code="·"
          label="귀속연월"
          value={formatYearMonthIso(filing.year, filing.month)}
        />
        <HometaxRow code="·" label="지급연월" value={paymentLabel} />
        <HometaxRow
          code="·"
          label="제출연월"
          value={formatYearMonthIso(submit.year, submit.month)}
        />
        <View style={styles.checklist}>
          <Text style={styles.checklistItem}>· 원천신고구분: 매월</Text>
          <Text style={styles.checklistItem}>· 신고구분: 정기</Text>
          <Text style={styles.checklistItem}>· 소득종류: 근로소득</Text>
          <Text style={styles.checklistItem}>· 연말정산포함: 부</Text>
          <Text style={styles.checklistItem}>
            · 환급신청 여: {hasRefund ? '여' : '부'}
          </Text>
        </View>
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionPath}>
          원천징수이행상황신고서 › 근로소득
        </Text>
        <Text style={styles.cardTitle}>A01 간이세액</Text>
        <Text style={styles.hint}>
          아래 숫자를 홈택스 2단계 A01 행에 그대로 입력하세요.
        </Text>
        <HometaxRow
          code="(4)"
          label="소득지급 인원"
          value={`${a01.employeeCount}명`}
        />
        <HometaxRow
          code="(5)"
          label="소득지급 총지급액"
          value={`${formatAmount(a01.totalGross)}원`}
        />
        <NationalTaxRows block={a01} emphasizeNet />
        <LocalTaxRows block={a01} />
        {a01HasRefundOffset ? (
          <Text style={styles.footnote}>
            (10) = (6)−(9) = {formatAmount(a01.withholdingTax)}−
            {formatAmount(a01.monthlyRefundOffset)} ={' '}
            {formatAmount(a01.netTax)}원
          </Text>
        ) : (
          <Text style={styles.footnote}>
            가산세·당월조정환급이 없으면 (10)은 (6)과 같습니다.
          </Text>
        )}
      </SurfaceCard>

      <A02Block breakdown={breakdown} />
      <A10Block breakdown={breakdown} />

      {snapshotLines.length > 0 ? (
        <SurfaceCard style={styles.card}>
          <Text style={styles.cardTitle}>계산 근거 (직원별)</Text>
          <Text style={styles.hint}>
            홈택스에는 합계만 입력합니다. 아래는 우리 앱 계산 근거입니다.
          </Text>
          {snapshotLines.map((line) => (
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
                총지급 {formatAmount(line.grossSalary)}원 · 비과세{' '}
                {formatAmount(line.nonTaxableAmount)}원 · 과세{' '}
                {formatAmount(line.taxableSalary)}원
              </Text>
              <Text style={styles.lineMeta}>
                원천세 {formatAmount(line.withholdingTax)}원 · 지방{' '}
                {formatAmount(line.localTax)}원
              </Text>
            </View>
          ))}
        </SurfaceCard>
      ) : null}

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionPath}>납부(환급신청)할 세액 (5단계)</Text>
        <Text style={styles.cardTitle}>근로소득</Text>
        <HometaxRow
          code="⑩"
          label="소득세(가산세 포함)"
          value={`${formatAmount(payment.incomeTaxDue)}원`}
          emphasize={payment.incomeTaxDue > 0}
        />
        <HometaxRow code="⑪" label="농어촌특별세" value="0원" />
        <Text style={styles.footnote}>
          ⑩ = A10 (10) 납부세액 합계 ({formatAmount(a10.netTax)}원)와
          동일합니다.
        </Text>
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionPath}>제출 전 확인 (6단계)</Text>
        <Text style={styles.cardTitle}>납부·환급</Text>
        <HometaxRow
          code="·"
          label="소득세 납부세액"
          value={`${formatAmount(payment.incomeTaxDue)}원`}
          emphasize={payment.incomeTaxDue > 0}
        />
        <HometaxRow
          code="·"
          label="환급신청액 소득세"
          value={`${formatAmount(payment.generalRefundTax)}원`}
          emphasize={hasRefund}
        />
        <HometaxRow
          code="·"
          label="지방소득세 납부(위택스)"
          value={`${formatAmount(payment.localTaxDue)}원`}
        />
        <HometaxRow
          code="·"
          label="지방소득세 환급신청"
          value={`${formatAmount(payment.generalRefundLocalTax)}원`}
        />
        {hasRefund ? (
          <Text style={styles.footnote}>
            환급세액 조정 (15) 일반환급에 위 환급신청액을 입력하고 환급신청
            여를 「여」로 선택하세요.
          </Text>
        ) : (
          <Text style={styles.footnote}>
            순 환급이 없으면 환급신청액은 0원·환급신청 여 「부」입니다.
          </Text>
        )}
      </SurfaceCard>

      <SurfaceCard style={styles.cardMuted}>
        <Text style={styles.cardTitle}>지방소득세 (별도 신고)</Text>
        <Text style={styles.hint}>
          지방소득세는 위택스 등에서 별도 신고합니다. A10 지방 (10)과
          동일한 값을 입력하세요.
        </Text>
        <HometaxRow
          code="·"
          label="A10 지방 (10) 납부"
          value={formatHometaxTaxAmount(a10.localNetTax)}
          emphasize={payment.localTaxDue > 0}
        />
        {payment.generalRefundLocalTax > 0 ? (
          <HometaxRow
            code="·"
            label="A10 지방 환급"
            value={`${formatAmount(payment.generalRefundLocalTax)}원`}
          />
        ) : null}
        <HometaxRow
          code="·"
          label="국세+지방 합계(참고)"
          value={`${formatAmount(
            payment.incomeTaxDue + payment.localTaxDue,
          )}원`}
        />
      </SurfaceCard>

      <SurfaceCard style={styles.cardMuted}>
        <Text style={styles.cardTitle}>신고서 부표 (3~4단)</Text>
        <Text style={styles.hint}>
          직원 급여(간이세액{breakdown.a02.employeeCount > 0 ? '·중도퇴사' : ''})만
          신고하는 경우 부표 작성 내역이 없습니다.
          「작성할 내역이 없습니다」이면 다음으로 이동하세요.
        </Text>
      </SurfaceCard>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  cardMuted: { gap: 8, backgroundColor: colors.background },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  subsectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginTop: 8,
  },
  sectionPath: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  footnote: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  checklist: { gap: 4, marginTop: 4 },
  checklistItem: { fontSize: 13, color: colors.textSecondary },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.gap,
    paddingVertical: 6,
  },
  rowLabel: {
    flex: 1,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'right',
  },
  rowValueEmphasis: { color: colors.primary, fontWeight: '700' },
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
});
