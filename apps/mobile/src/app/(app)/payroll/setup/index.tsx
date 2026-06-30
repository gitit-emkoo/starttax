import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  getEmployees,
  patchEmployee,
  postEmployee,
  type EmployeeRecord,
} from '@/api/endpoints/employees';
import {
  getPayrollSnapshots,
  putPayrollSnapshots,
  type PayrollSnapshotLine,
} from '@/api/endpoints/payroll';
import { ErrorBanner } from '@/components/ErrorBanner';
import { InsuranceMonthEditor } from '@/components/payroll/InsuranceMonthEditor';
import { ResignationSetupModal } from '@/components/payroll/ResignationSetupModal';
import { ResignedEmployeesGateRow } from '@/components/payroll/ResignedEmployeesGateRow';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { queryKeys } from '@/hooks/queries/keys';
import { formatIsoDateLabel } from '@/lib/date-input';
import { formatAmount } from '@/lib/format';
import { currentYearMonth, formatMonthLabel } from '@/lib/month';
import { partitionSetupEmployees } from '@/lib/payroll-setup-employees';
import { colors, spacing } from '@/theme/design';

function RepresentativeBadge() {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>대표</Text>
    </View>
  );
}

function ResignationBadge({ terminatedAt }: { terminatedAt: string }) {
  return (
    <View style={styles.resignBadge}>
      <Text style={styles.resignBadgeText}>
        퇴사 {formatIsoDateLabel(terminatedAt.slice(0, 10))}
      </Text>
    </View>
  );
}

function saveSuccessMessage(from: 'withholding' | 'home' | undefined): string {
  if (from === 'withholding') {
    return '기초자료가 저장되었습니다. 홈에서 원천세 신고를 다시 열어 변경 내용을 확인해 주세요.';
  }
  return '기초자료가 저장되었습니다.';
}

type EmployeePatchBody = {
  name: string;
  baseSalary: number;
  defaultNonTaxableMeal: number;
  dependentFamilyCount: number;
  childrenUnder20Count: number;
  insuranceApplied: boolean;
  terminatedAt: string | null;
};

function isEmployeeSetupSaved(employee: EmployeeRecord): boolean {
  return employee.baseSalary != null && employee.baseSalary > 0;
}

function shouldStartExpanded(
  employee: EmployeeRecord,
  showCancel?: boolean,
): boolean {
  return showCancel === true || !isEmployeeSetupSaved(employee);
}

function formatBaseSalaryLabel(baseSalary: number | null): string {
  if (baseSalary == null || baseSalary <= 0) return '미입력';
  return `${formatAmount(baseSalary)}원`;
}

function EmployeeCard({
  employee,
  onSaved,
  onSetupComplete,
  saveContext,
  onReturnHome,
  previewYear,
  previewMonth,
  snapshotLine,
  showCancel,
  onCancelPress,
  cancelLoading,
}: {
  employee: EmployeeRecord;
  onSaved: () => Promise<void>;
  onSetupComplete?: () => void;
  saveContext?: 'withholding' | 'home';
  onReturnHome?: () => void;
  previewYear: number;
  previewMonth: number;
  snapshotLine?: PayrollSnapshotLine;
  showCancel?: boolean;
  onCancelPress?: () => void;
  cancelLoading?: boolean;
}) {
  const [name, setName] = useState(employee.name);
  const [baseSalary, setBaseSalary] = useState(
    employee.baseSalary != null ? String(employee.baseSalary) : '',
  );
  const [meal, setMeal] = useState(
    employee.defaultNonTaxableMeal > 0
      ? String(employee.defaultNonTaxableMeal)
      : '',
  );
  const [familyCount, setFamilyCount] = useState(
    String(employee.dependentFamilyCount),
  );
  const [children, setChildren] = useState(
    String(employee.childrenUnder20Count),
  );
  const [insurance, setInsurance] = useState(employee.insuranceApplied);
  const [terminationDate, setTerminationDate] = useState<string | null>(
    employee.terminatedAt?.slice(0, 10) ?? null,
  );
  const [resignModalOpen, setResignModalOpen] = useState(false);
  const [resignModalError, setResignModalError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(() =>
    shouldStartExpanded(employee, showCancel),
  );

  useEffect(() => {
    if (shouldStartExpanded(employee, showCancel)) {
      setExpanded(true);
    }
  }, [employee.id, employee.baseSalary, showCancel]);

  const previewInput = useMemo(
    () => ({
      year: previewYear,
      month: previewMonth,
      baseSalary: Number(baseSalary) || 0,
      insuranceApplied: insurance,
      isRepresentative: employee.isRepresentative,
      defaultNonTaxableMeal: Number(meal) || 0,
      dependentFamilyCount: Number(familyCount) || 1,
      childrenUnder20Count: Number(children) || 0,
    }),
    [
      previewYear,
      previewMonth,
      baseSalary,
      insurance,
      employee.isRepresentative,
      meal,
      familyCount,
      children,
    ],
  );

  useEffect(() => {
    setName(employee.name);
    setBaseSalary(
      employee.baseSalary != null ? String(employee.baseSalary) : '',
    );
    setMeal(
      employee.defaultNonTaxableMeal > 0
        ? String(employee.defaultNonTaxableMeal)
        : '',
    );
    setFamilyCount(String(employee.dependentFamilyCount));
    setChildren(String(employee.childrenUnder20Count));
    setInsurance(employee.insuranceApplied);
    setTerminationDate(employee.terminatedAt?.slice(0, 10) ?? null);
  }, [
    employee.id,
    employee.name,
    employee.baseSalary,
    employee.defaultNonTaxableMeal,
    employee.dependentFamilyCount,
    employee.childrenUnder20Count,
    employee.insuranceApplied,
    employee.terminatedAt,
  ]);

  const isResigned = terminationDate != null;

  function isDirty(): boolean {
    return (
      name.trim() !== employee.name ||
      (Number(baseSalary) || 0) !== (employee.baseSalary ?? 0) ||
      (Number(meal) || 0) !== employee.defaultNonTaxableMeal ||
      (Number(familyCount) || 1) !== employee.dependentFamilyCount ||
      (Number(children) || 0) !== employee.childrenUnder20Count ||
      insurance !== employee.insuranceApplied ||
      (terminationDate ?? null) !== (employee.terminatedAt?.slice(0, 10) ?? null)
    );
  }

  function handleExpandPress() {
    if (expanded) return;
    setExpanded(true);
  }

  function handleCollapsePress() {
    if (!expanded) return;
    if (showCancel || !isEmployeeSetupSaved(employee)) {
      return;
    }
    if (isDirty()) {
      Alert.alert(
        '저장하지 않은 변경',
        '수정한 내용이 있습니다. 저장하지 않고 접을까요?',
        [
          { text: '계속 수정', style: 'cancel' },
          {
            text: '접기',
            onPress: () => {
              setName(employee.name);
              setBaseSalary(
                employee.baseSalary != null ? String(employee.baseSalary) : '',
              );
              setMeal(
                employee.defaultNonTaxableMeal > 0
                  ? String(employee.defaultNonTaxableMeal)
                  : '',
              );
              setFamilyCount(String(employee.dependentFamilyCount));
              setChildren(String(employee.childrenUnder20Count));
              setInsurance(employee.insuranceApplied);
              setTerminationDate(employee.terminatedAt?.slice(0, 10) ?? null);
              setExpanded(false);
            },
          },
        ],
      );
      return;
    }
    setExpanded(false);
  }

  function buildPatchBody(terminatedAt: string | null): EmployeePatchBody {
    return {
      name: name.trim(),
      baseSalary: Number(baseSalary) || 0,
      defaultNonTaxableMeal: Number(meal) || 0,
      dependentFamilyCount: Number(familyCount) || 1,
      childrenUnder20Count: Number(children) || 0,
      insuranceApplied: insurance,
      terminatedAt,
    };
  }

  async function afterSaveSuccess() {
    await onSaved();
    onSetupComplete?.();
    const savedSalary = Number(baseSalary) || 0;
    if (savedSalary > 0) {
      setExpanded(false);
    }
    if (saveContext) {
      Alert.alert('저장 완료', saveSuccessMessage(saveContext), [
        { text: '확인', onPress: onReturnHome },
      ]);
    }
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      patchEmployee(employee.id, buildPatchBody(terminationDate)),
    onSuccess: afterSaveSuccess,
  });

  const saveWithInsuranceResetMutation = useMutation({
    mutationFn: async () => {
      await patchEmployee(employee.id, buildPatchBody(terminationDate));
      if (!snapshotLine) return;
      await putPayrollSnapshots({
        year: previewYear,
        month: previewMonth,
        lines: [
          {
            employeeId: employee.id,
            grossSalary: snapshotLine.grossSalary,
            nonTaxableAmount: snapshotLine.nonTaxableAmount,
            paymentStatus: snapshotLine.paymentStatus,
            paymentDate: snapshotLine.paymentDate ?? undefined,
            resetInsuranceOverride: true,
          },
        ],
      });
    },
    onSuccess: afterSaveSuccess,
  });

  const baseSalaryChanged =
    (Number(baseSalary) || 0) !== (employee.baseSalary ?? 0);
  const monthLabel = formatMonthLabel(previewYear, previewMonth);
  const showInsuranceResetPrompt =
    baseSalaryChanged &&
    snapshotLine?.isInsuranceOverridden === true &&
    snapshotLine.confirmed !== true;

  function handleSavePress() {
    if (showInsuranceResetPrompt) {
      Alert.alert(
        '기본급 변경',
        `${monthLabel} 보험료를 직접 수정해 두었습니다. 기본급이 바뀌면 자동 계산과 다를 수 있어요.`,
        [
          { text: '취소', style: 'cancel' },
          { text: '저장만', onPress: () => saveMutation.mutate() },
          {
            text: '저장 후 보험 되돌리기',
            onPress: () => saveWithInsuranceResetMutation.mutate(),
          },
        ],
      );
      return;
    }
    saveMutation.mutate();
  }

  const resignSaveMutation = useMutation({
    mutationFn: (terminatedAt: string) =>
      patchEmployee(employee.id, buildPatchBody(terminatedAt)),
    onSuccess: async (_data, terminatedAt) => {
      setTerminationDate(terminatedAt);
      setResignModalOpen(false);
      setResignModalError(null);
      await afterSaveSuccess();
    },
    onError: (error: Error) => {
      setResignModalError(error.message || '저장에 실패했습니다.');
    },
  });

  const clearResignMutation = useMutation({
    mutationFn: () =>
      patchEmployee(employee.id, { ...buildPatchBody(null), isActive: true }),
    onSuccess: async () => {
      setTerminationDate(null);
      await afterSaveSuccess();
    },
  });

  function handleResignToggle(next: boolean) {
    if (employee.isRepresentative) {
      return;
    }

    if (next) {
      setResignModalError(null);
      setResignModalOpen(true);
      return;
    }

    if (!terminationDate) {
      return;
    }

    Alert.alert(
      '퇴사 처리 취소',
      `${employee.name} 님의 퇴사일을 삭제합니다. 이미 확정·신고한 퇴사월이 있다면 원천세 화면에서 마감 취소 후 다시 진행해 주세요.`,
      [
        { text: '아니오', style: 'cancel' },
        {
          text: '퇴사 취소',
          style: 'destructive',
          onPress: () => clearResignMutation.mutate(),
        },
      ],
    );
  }

  function handleResignModalCancel() {
    setResignModalOpen(false);
    setResignModalError(null);
  }

  return (
    <>
      <SurfaceCard style={styles.card}>
        <Pressable
          onPress={
            expanded
              ? isEmployeeSetupSaved(employee) && !showCancel
                ? handleCollapsePress
                : undefined
              : handleExpandPress
          }
          style={styles.cardHeaderPressable}
          accessibilityRole="button"
          accessibilityLabel={
            expanded
              ? `${employee.name} 기초자료 접기`
              : `${employee.name} 기초자료 펼치기`
          }
        >
          <View style={styles.cardHeaderRow}>
            <View style={styles.titleRow}>
              <Text style={styles.cardTitle}>{name.trim() || employee.name}</Text>
              {employee.isRepresentative ? <RepresentativeBadge /> : null}
              {isResigned && terminationDate ? (
                <ResignationBadge terminatedAt={terminationDate} />
              ) : null}
            </View>
            <Text style={styles.cardChevron}>
              {!expanded
                ? '›'
                : isEmployeeSetupSaved(employee) && !showCancel
                  ? '∨'
                  : ''}
            </Text>
          </View>
          {!expanded ? (
            <Text style={styles.collapsedMeta}>
              기본급 {formatBaseSalaryLabel(employee.baseSalary)} · 4대보험{' '}
              {employee.insuranceApplied ? '적용' : '미적용'}
            </Text>
          ) : null}
        </Pressable>

        {expanded ? (
          <>
        <Text style={styles.label}>이름</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} />

        <Text style={styles.label}>기본급</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={baseSalary}
          onChangeText={setBaseSalary}
        />

        <Text style={styles.label}>기본 비과세 (선택)</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          placeholder="없으면 비워두세요"
          value={meal}
          onChangeText={setMeal}
        />

        <Text style={styles.label}>공제대상가족 수 (본인 포함)</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={familyCount}
          onChangeText={setFamilyCount}
        />

        <Text style={styles.label}>8세 이상 20세 이하 자녀 수</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={children}
          onChangeText={setChildren}
        />

        <View style={styles.switchRow}>
          <Text style={styles.label}>4대보험 적용</Text>
          <Switch value={insurance} onValueChange={setInsurance} />
        </View>
        {insurance ? (
          <InsuranceMonthEditor
            employeeId={employee.id}
            previewInput={previewInput}
            snapshotLine={snapshotLine}
            onSaved={onSaved}
            saveContext={saveContext}
            onReturnAfterSave={
              saveContext === 'withholding' ? onReturnHome : undefined
            }
          />
        ) : (
          <Text style={styles.hint}>
            4대보험 미적용 — 급여명세·실지급에 보험 공제가 반영되지 않습니다.
          </Text>
        )}

        {!employee.isRepresentative ? (
          <>
            <View style={styles.switchRow}>
              <View style={styles.switchLabelBlock}>
                <Text style={styles.label}>퇴사 처리</Text>
                <Text style={styles.switchSubLabel}>
                  켜면 퇴사일 입력 후 A02 중도퇴사 신고값에 반영됩니다.
                </Text>
              </View>
              <Switch value={isResigned} onValueChange={handleResignToggle} />
            </View>
            {isResigned && terminationDate ? (
              <>
                <Text style={styles.hint}>
                  퇴사일 {formatIsoDateLabel(terminationDate)} — 퇴사월
                  원천세 신고를 완료(FILED)하기 전까지 기초자료에서 수정할 수
                  있습니다.
                </Text>
                <Pressable
                  onPress={() => {
                    setResignModalError(null);
                    setResignModalOpen(true);
                  }}
                >
                  <Text style={styles.editLink}>퇴사일 수정</Text>
                </Pressable>
              </>
            ) : null}
          </>
        ) : null}

        <View style={showCancel ? styles.cardActions : undefined}>
          {showCancel ? (
            <PrimaryButton
              title="취소"
              variant="secondary"
              onPress={onCancelPress}
              loading={cancelLoading}
              disabled={saveMutation.isPending || cancelLoading}
              style={styles.cardActionBtn}
            />
          ) : null}
          <PrimaryButton
            title="저장"
            loading={
              saveMutation.isPending || saveWithInsuranceResetMutation.isPending
            }
            disabled={cancelLoading}
            onPress={handleSavePress}
            style={showCancel ? styles.cardActionBtn : undefined}
          />
        </View>
        <ErrorBanner
          error={saveMutation.error ?? saveWithInsuranceResetMutation.error}
        />
        <ErrorBanner error={clearResignMutation.error} />
          </>
        ) : null}
      </SurfaceCard>

      {!employee.isRepresentative ? (
        <ResignationSetupModal
          visible={resignModalOpen}
          employeeName={name.trim() || employee.name}
          initialDate={terminationDate ?? ''}
          saving={resignSaveMutation.isPending}
          validationError={resignModalError}
          onCancel={handleResignModalCancel}
          onSave={(date) => {
            setResignModalError(null);
            resignSaveMutation.mutate(date);
          }}
        />
      ) : null}
    </>
  );
}

export default function PayrollSetupScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromWithholding = from === 'withholding';
  const fromHome = from === 'home';
  const saveContext = fromWithholding
    ? 'withholding'
    : fromHome
      ? 'home'
      : undefined;
  const [newName, setNewName] = useState('');
  const [pendingNewEmployeeId, setPendingNewEmployeeId] = useState<string | null>(
    null,
  );
  const { year: previewYear, month: previewMonth } = useMemo(
    () => currentYearMonth(),
    [],
  );

  const employeesQuery = useQuery({
    queryKey: queryKeys.employees(),
    queryFn: getEmployees,
  });

  const snapshotsQuery = useQuery({
    queryKey: queryKeys.payrollSnapshots(previewYear, previewMonth),
    queryFn: () => getPayrollSnapshots(previewYear, previewMonth),
    enabled: employeesQuery.isSuccess,
  });

  const canAddEmployee = newName.trim().length > 0;

  const { active: activeEmployees, resigned: resignedEmployees } =
    partitionSetupEmployees(employeesQuery.data ?? []);

  const addMutation = useMutation({
    mutationFn: () => postEmployee({ name: newName.trim() }),
    onSuccess: async (employee) => {
      setNewName('');
      setPendingNewEmployeeId(employee.id);
      await refreshAll();
    },
  });

  const cancelNewEmployeeMutation = useMutation({
    mutationFn: (employeeId: string) =>
      patchEmployee(employeeId, { isActive: false }),
    onSuccess: async () => {
      setPendingNewEmployeeId(null);
      await refreshAll();
    },
  });

  function handleCancelNewEmployee(employeeId: string, employeeName: string) {
    Alert.alert(
      '직원 추가 취소',
      `${employeeName} 님 등록을 취소할까요?\n입력한 내용은 저장되지 않습니다.`,
      [
        { text: '닫기', style: 'cancel' },
        {
          text: '취소',
          style: 'destructive',
          onPress: () => cancelNewEmployeeMutation.mutate(employeeId),
        },
      ],
    );
  }

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: queryKeys.employees() });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.payrollSetupStatus(),
    });
    await queryClient.invalidateQueries({ queryKey: ['payroll'] });
    await employeesQuery.refetch();
    await snapshotsQuery.refetch();
  }

  return (
    <>
      <Stack.Screen options={{ title: '급여 기초/4대보험' }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <Text style={styles.lead}>
          대표/직원의 기본급과 4대보험 공제정보를 관리합니다.
        </Text>

        {fromWithholding ? (
          <SurfaceCard style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>원천세 신고 — 기초자료 수정</Text>
            <Text style={styles.hint}>
              급여 변동·퇴사 처리 후 저장하면 확인 창이 뜹니다. 확인을 누르면
              홈으로 이동하니 「원천세 신고」를 다시 열어 변경 내용(A01·A02)을
              확인해 주세요.
            </Text>
          </SurfaceCard>
        ) : null}

        {employeesQuery.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          activeEmployees.map((employee) => (
            <EmployeeCard
              key={employee.id}
              employee={employee}
              onSaved={refreshAll}
              onSetupComplete={() => {
                if (pendingNewEmployeeId === employee.id) {
                  setPendingNewEmployeeId(null);
                }
              }}
              saveContext={saveContext}
              onReturnHome={() => router.replace('/(app)/home')}
              previewYear={previewYear}
              previewMonth={previewMonth}
              snapshotLine={snapshotsQuery.data?.lines.find(
                (line) => line.employeeId === employee.id,
              )}
              showCancel={employee.id === pendingNewEmployeeId}
              onCancelPress={() =>
                handleCancelNewEmployee(employee.id, employee.name)
              }
              cancelLoading={cancelNewEmployeeMutation.isPending}
            />
          ))
        )}

        <SurfaceCard style={styles.card}>
          <Text style={styles.cardTitle}>직원 추가</Text>
          <TextInput
            style={styles.input}
            placeholder="이름"
            value={newName}
            onChangeText={setNewName}
          />
          <PrimaryButton
            key={canAddEmployee ? 'add-ready' : 'add-idle'}
            title="직원 추가"
            variant={canAddEmployee ? 'primary' : 'secondary'}
            loading={addMutation.isPending}
            disabled={!canAddEmployee}
            onPress={() => addMutation.mutate()}
          />
          <ErrorBanner error={addMutation.error} />
        </SurfaceCard>

        {!employeesQuery.isLoading && resignedEmployees.length > 0 ? (
          <ResignedEmployeesGateRow
            count={resignedEmployees.length}
            onPress={() => router.push('/payroll/setup/resigned' as '/closing')}
          />
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.screen, gap: spacing.gap, paddingBottom: 40 },
  lead: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  card: { gap: 8 },
  noticeCard: { gap: 6, backgroundColor: colors.primarySoft },
  noticeTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardHeaderPressable: { gap: 4 },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.gap,
  },
  cardChevron: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.textMuted,
    lineHeight: 22,
    paddingTop: 1,
  },
  collapsedMeta: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
  badge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: { fontSize: 12, fontWeight: '600', color: colors.primary },
  resignBadge: {
    backgroundColor: '#FFF4ED',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  resignBadgeText: { fontSize: 12, fontWeight: '600', color: '#C4320A' },
  label: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  switchLabelBlock: { flex: 1, paddingRight: 12, gap: 2 },
  switchSubLabel: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  input: {
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  editLink: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    marginTop: 2,
  },
  cardActions: {
    flexDirection: 'row',
    gap: spacing.gap,
  },
  cardActionBtn: { flex: 1, marginVertical: 0 },
});
