import { StyleSheet, Text, View } from 'react-native';
import type { EmployeeRecord } from '@/api/endpoints/employees';
import { SurfaceCard } from '@/components/SurfaceCard';
import { formatAmount } from '@/lib/format';
import { formatIsoDateLabel } from '@/lib/date-input';
import { formatYearMonthIso } from '@/lib/month';
import { colors } from '@/theme/design';

type Props = {
  employee: EmployeeRecord;
};

export function ResignedEmployeeCard({ employee }: Props) {
  const terminatedAt = employee.terminatedAt?.slice(0, 10);
  const attribution =
    terminatedAt != null
      ? formatYearMonthIso(
          Number(terminatedAt.slice(0, 4)),
          Number(terminatedAt.slice(5, 7)),
        )
      : null;

  return (
    <SurfaceCard style={styles.card}>
      <View style={styles.titleRow}>
        <Text style={styles.name}>{employee.name}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>퇴사 완료</Text>
        </View>
      </View>
      {terminatedAt ? (
        <Text style={styles.meta}>
          퇴사일 {formatIsoDateLabel(terminatedAt)}
          {attribution ? ` · ${attribution} 귀속 원천세 신고 완료` : ''}
        </Text>
      ) : null}
      <Text style={styles.meta}>
        퇴사 당시 기본급 {formatAmount(employee.baseSalary ?? 0)}원
        {employee.defaultNonTaxableMeal > 0
          ? ` · 비과세 ${formatAmount(employee.defaultNonTaxableMeal)}원`
          : ''}
      </Text>
      <Text style={styles.hint}>
        퇴사월 원천세(A02) 신고가 마감되어 조회 전용입니다. 수정하려면 해당
        귀속월 원천세에서 마감 취소 후 다시 진행해 주세요.
      </Text>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6, backgroundColor: colors.background },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  badge: {
    backgroundColor: '#F2F4F7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  meta: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18, marginTop: 2 },
});
