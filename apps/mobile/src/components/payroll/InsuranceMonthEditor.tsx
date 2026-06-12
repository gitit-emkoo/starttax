import { useMutation } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  postInsurancePreview,
  postPayrollSnapshotsPrepare,
  putPayrollSnapshots,
  type InsurancePreviewData,
  type PayrollSnapshotLine,
} from '@/api/endpoints/payroll';
import { PrimaryButton } from '@/components/PrimaryButton';
import { formatAmount } from '@/lib/format';
import { formatMonthLabel } from '@/lib/month';
import { colors } from '@/theme/design';

type PreviewInput = {
  year: number;
  month: number;
  baseSalary: number;
  insuranceApplied: boolean;
  isRepresentative: boolean;
  defaultNonTaxableMeal: number;
  dependentFamilyCount: number;
  childrenUnder20Count: number;
};

type InsuranceAmounts = {
  nationalPensionEmployee: string;
  healthInsuranceEmployee: string;
  longTermCareEmployee: string;
  employmentInsuranceEmployee: string;
  nationalPensionEmployer: string;
  healthInsuranceEmployer: string;
  longTermCareEmployer: string;
  employmentInsuranceEmployer: string;
  workersCompEmployer: string;
};

function toAmountStrings(source: {
  nationalPensionEmployee: number;
  healthInsuranceEmployee: number;
  longTermCareEmployee: number;
  employmentInsuranceEmployee: number;
  nationalPensionEmployer: number;
  healthInsuranceEmployer: number;
  longTermCareEmployer: number;
  employmentInsuranceEmployer: number;
  workersCompEmployer: number;
}): InsuranceAmounts {
  return {
    nationalPensionEmployee: String(source.nationalPensionEmployee),
    healthInsuranceEmployee: String(source.healthInsuranceEmployee),
    longTermCareEmployee: String(source.longTermCareEmployee),
    employmentInsuranceEmployee: String(source.employmentInsuranceEmployee),
    nationalPensionEmployer: String(source.nationalPensionEmployer),
    healthInsuranceEmployer: String(source.healthInsuranceEmployer),
    longTermCareEmployer: String(source.longTermCareEmployer),
    employmentInsuranceEmployer: String(source.employmentInsuranceEmployer),
    workersCompEmployer: String(source.workersCompEmployer),
  };
}

function parseAmounts(values: InsuranceAmounts) {
  return {
    nationalPensionEmployee: Number(values.nationalPensionEmployee) || 0,
    healthInsuranceEmployee: Number(values.healthInsuranceEmployee) || 0,
    longTermCareEmployee: Number(values.longTermCareEmployee) || 0,
    employmentInsuranceEmployee: Number(values.employmentInsuranceEmployee) || 0,
    nationalPensionEmployer: Number(values.nationalPensionEmployer) || 0,
    healthInsuranceEmployer: Number(values.healthInsuranceEmployer) || 0,
    longTermCareEmployer: Number(values.longTermCareEmployer) || 0,
    employmentInsuranceEmployer: Number(values.employmentInsuranceEmployer) || 0,
    workersCompEmployer: Number(values.workersCompEmployer) || 0,
  };
}

type Props = {
  employeeId: string;
  previewInput: PreviewInput;
  snapshotLine?: PayrollSnapshotLine;
  onSaved: () => Promise<void>;
  saveContext?: 'withholding' | 'home';
  onReturnAfterSave?: () => void;
};

export function InsuranceMonthEditor({
  employeeId,
  previewInput,
  snapshotLine,
  onSaved,
  saveContext,
  onReturnAfterSave,
}: Props) {
  const monthLabel = formatMonthLabel(previewInput.year, previewInput.month);
  const isEmployee = !previewInput.isRepresentative && previewInput.insuranceApplied;
  const [expanded, setExpanded] = useState(false);
  const [preview, setPreview] = useState<InsurancePreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [amounts, setAmounts] = useState<InsuranceAmounts | null>(null);
  const isOverridden = snapshotLine?.isInsuranceOverridden === true;

  useEffect(() => {
    if (!previewInput.insuranceApplied) {
      setPreview(null);
      setAmounts(null);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    const timer = setTimeout(() => {
      postInsurancePreview(previewInput)
        .then((data) => {
          if (cancelled) return;
          setPreview(data);
          if (snapshotLine?.isInsuranceOverridden) {
            setAmounts(toAmountStrings(snapshotLine));
          } else {
            setAmounts(toAmountStrings(data));
          }
        })
        .catch(() => {
          if (!cancelled) setPreview(null);
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [previewInput, snapshotLine]);

  const employeeTotal = useMemo(() => {
    if (!amounts) return 0;
    const p = parseAmounts(amounts);
    return (
      p.nationalPensionEmployee +
      p.healthInsuranceEmployee +
      p.longTermCareEmployee +
      p.employmentInsuranceEmployee
    );
  }, [amounts]);

  const employerTotal = useMemo(() => {
    if (!amounts) return 0;
    const p = parseAmounts(amounts);
    return (
      p.nationalPensionEmployer +
      p.healthInsuranceEmployer +
      p.longTermCareEmployer +
      p.employmentInsuranceEmployer +
      p.workersCompEmployer
    );
  }, [amounts]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!amounts) throw new Error('보험료를 불러오지 못했습니다.');

      let line = snapshotLine;
      if (!line) {
        const prepared = await postPayrollSnapshotsPrepare(
          previewInput.year,
          previewInput.month,
        );
        line = prepared.lines.find((l) => l.employeeId === employeeId);
      }
      if (!line) {
        throw new Error('이번 달 급여 스냅샷을 찾을 수 없습니다.');
      }

      const parsed = parseAmounts(amounts);
      return putPayrollSnapshots({
        year: previewInput.year,
        month: previewInput.month,
        lines: [
          {
            employeeId,
            grossSalary: line.grossSalary,
            nonTaxableAmount: line.nonTaxableAmount,
            paymentStatus: line.paymentStatus,
            paymentDate: line.paymentDate ?? undefined,
            ...parsed,
            isInsuranceOverridden: true,
          },
        ],
      });
    },
    onSuccess: async () => {
      await onSaved();
      const message =
        saveContext === 'withholding'
          ? `${monthLabel} 보험료만 반영했습니다. 기본급·가입 설정은 그대로입니다. 원천세 신고를 다시 확인해 주세요.`
          : `${monthLabel} 보험료만 반영했습니다. 기본급·가입 설정은 그대로입니다.`;
      Alert.alert('저장 완료', message, [
        { text: '확인', onPress: onReturnAfterSave },
      ]);
    },
  });

  const resetMutation = useMutation({
    mutationFn: async () => {
      if (!snapshotLine) {
        throw new Error('저장된 보험료 수정이 없습니다.');
      }
      return putPayrollSnapshots({
        year: previewInput.year,
        month: previewInput.month,
        lines: [
          {
            employeeId,
            grossSalary: snapshotLine.grossSalary,
            nonTaxableAmount: snapshotLine.nonTaxableAmount,
            paymentStatus: snapshotLine.paymentStatus,
            paymentDate: snapshotLine.paymentDate ?? undefined,
            resetInsuranceOverride: true,
          },
        ],
      });
    },
    onSuccess: async () => {
      await onSaved();
      if (preview) {
        setAmounts(toAmountStrings(preview));
      }
      setExpanded(false);
    },
  });

  function confirmReset() {
    Alert.alert(
      '자동 계산으로 되돌리기',
      '자동 계산값으로 되돌릴까요? 직접 입력한 보험료는 사라집니다.',
      [
        { text: '취소', style: 'cancel' },
        { text: '되돌리기', onPress: () => resetMutation.mutate() },
      ],
    );
  }

  if (previewLoading && !preview) {
    return <ActivityIndicator color={colors.primary} style={styles.loader} />;
  }

  if (!preview || !amounts) {
    return (
      <Text style={styles.hint}>
        4대보험 계산을 불러오지 못했습니다. 기본급을 확인해 주세요.
      </Text>
    );
  }

  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>4대보험 (기본급 기준 자동 계산)</Text>
      <Text style={styles.panelMeta}>
        {monthLabel} 신고분 · 보수월액 {formatAmount(preview.insuranceBaseSalary)}
        원 · 요율 {preview.insuranceRateVersion}
        {isOverridden ? ' · 직접 수정됨' : ''}
      </Text>
      <Text style={styles.summaryLine}>
        직원 공제 합계 {formatAmount(employeeTotal)}원 · 회사부담 합계{' '}
        {formatAmount(employerTotal)}원
      </Text>
      <Text style={styles.hint}>
        건강보험 정산 등 이번 달만 다른 경우, 공단 고지 금액에 맞게 수정하세요.
        기본급·가입을 바꾸면 앞으로 매달 적용됩니다.
      </Text>

      <Pressable onPress={() => setExpanded((v) => !v)}>
        <Text style={styles.toggleLink}>
          {expanded ? '항목 접기' : '보험 항목 수정'}
        </Text>
      </Pressable>

      {expanded ? (
        <View style={styles.editBlock}>
          <Text style={styles.sectionLabel}>직원 부담 (급여 공제)</Text>
          <AmountField
            label="국민연금"
            value={amounts.nationalPensionEmployee}
            onChange={(v) =>
              setAmounts((prev) =>
                prev ? { ...prev, nationalPensionEmployee: v } : prev,
              )
            }
          />
          <AmountField
            label="건강보험"
            value={amounts.healthInsuranceEmployee}
            onChange={(v) =>
              setAmounts((prev) =>
                prev ? { ...prev, healthInsuranceEmployee: v } : prev,
              )
            }
          />
          <AmountField
            label="장기요양"
            value={amounts.longTermCareEmployee}
            onChange={(v) =>
              setAmounts((prev) =>
                prev ? { ...prev, longTermCareEmployee: v } : prev,
              )
            }
          />
          {isEmployee ? (
            <AmountField
              label="고용보험"
              value={amounts.employmentInsuranceEmployee}
              onChange={(v) =>
                setAmounts((prev) =>
                  prev ? { ...prev, employmentInsuranceEmployee: v } : prev,
                )
              }
            />
          ) : null}

          <Text style={styles.sectionLabel}>회사 부담</Text>
          <AmountField
            label="국민연금"
            value={amounts.nationalPensionEmployer}
            onChange={(v) =>
              setAmounts((prev) =>
                prev ? { ...prev, nationalPensionEmployer: v } : prev,
              )
            }
          />
          <AmountField
            label="건강보험"
            value={amounts.healthInsuranceEmployer}
            onChange={(v) =>
              setAmounts((prev) =>
                prev ? { ...prev, healthInsuranceEmployer: v } : prev,
              )
            }
          />
          <AmountField
            label="장기요양"
            value={amounts.longTermCareEmployer}
            onChange={(v) =>
              setAmounts((prev) =>
                prev ? { ...prev, longTermCareEmployer: v } : prev,
              )
            }
          />
          {isEmployee ? (
            <>
              <AmountField
                label="고용보험"
                value={amounts.employmentInsuranceEmployer}
                onChange={(v) =>
                  setAmounts((prev) =>
                    prev ? { ...prev, employmentInsuranceEmployer: v } : prev,
                  )
                }
              />
              <AmountField
                label="산재보험"
                value={amounts.workersCompEmployer}
                onChange={(v) =>
                  setAmounts((prev) =>
                    prev ? { ...prev, workersCompEmployer: v } : prev,
                  )
                }
              />
            </>
          ) : null}

          <PrimaryButton
            title={`${monthLabel} 보험료 저장`}
            loading={saveMutation.isPending}
            onPress={() => saveMutation.mutate()}
          />
          {isOverridden ? (
            <PrimaryButton
              title="자동 계산으로 되돌리기"
              variant="secondary"
              loading={resetMutation.isPending}
              onPress={confirmReset}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function AmountField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.amountRow}>
      <Text style={styles.amountLabel}>{label}</Text>
      <TextInput
        style={styles.amountInput}
        keyboardType="number-pad"
        value={value}
        onChangeText={onChange}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loader: { marginVertical: 8 },
  panel: {
    gap: 6,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  panelTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  panelMeta: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  summaryLine: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  toggleLink: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    marginTop: 4,
  },
  editBlock: { gap: 6, marginTop: 4 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 6,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  amountLabel: { flex: 1, fontSize: 13, color: colors.textSecondary },
  amountInput: {
    width: 120,
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    textAlign: 'right',
  },
});
