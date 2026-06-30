import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from '@react-navigation/native';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getClosingMonthlySummary,
  postClosingMonthClose,
  postClosingMonthReopen,
} from '@/api/endpoints/closing';
import { getPaymentSetup } from '@/api/endpoints/payment-setup';
import { getPayrollMonthStatus, getPayrollSetupStatus } from '@/api/endpoints/payroll';
import { getVatFilingCurrent } from '@/api/endpoints/vat';
import {
  getEmployedIncomePaymentStatement,
  getPaymentStatementCurrent,
  getPaymentStatementForPaymentMonth,
} from '@/api/endpoints/payment-statement';
import { getInsuranceTotalSalary } from '@/api/endpoints/insurance-total-salary';
import { PAYROLL_SECTION_COPY } from '@/constants/payrollSection';
import { freelancerPaymentRowSubtitle } from '@/lib/freelancer-payment-display';
import { FilingObligationRow } from '@/components/FilingObligationRow';
import { PayrollSectionFlowGuideSheet } from '@/components/PayrollSectionFlowGuideSheet';
import { FilingSectionFlowGuideSheet } from '@/components/FilingSectionFlowGuideSheet';
import { MonthlyTasksFlowGuideSheet } from '@/components/MonthlyTasksFlowGuideSheet';
import { MonthlyTaskRow } from '@/components/MonthlyTaskRow';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import {
  getFilingObligationDef,
  type FilingObligationDef,
} from '@/constants/filingObligations';
import { resolveSeasonalFilingObligations, employedIncomeTaxYearForFilingSeason } from '@/lib/filing-calendar';
import {
  LEDGER_MONTHLY_TASKS,
  type MonthlyTaskDef,
  type MonthlyTaskRoute,
} from '@/constants/monthlyTasks';
import { queryKeys } from '@/hooks/queries/keys';
import {
  filingStatusForItem,
  type FilingDisplayStatus,
} from '@/lib/filing-obligation-status';
import { monthReopenBlockedAlert } from '@/lib/vat-reopen-error';
import {
  calendarYearMonth,
  currentYearMonth,
  formatLedgerMonthLabel,
  formatMonthLabel,
} from '@/lib/month';
import {
  CORPORATE_ACCOUNTS_HOME_PROMPT,
  CORPORATE_ACCOUNTS_SHORT_LABEL,
} from '@/constants/corporateAccountsCopy';
import {
  bankUploadLockMessage,
  bankUploadLockReason,
  isLedgerMonthClosed,
  isUploadTaskId,
} from '@/lib/monthly-task-gates';
import {
  isTaskPressable,
  taskStatusForMonth,
  uploadCheckStateForTask,
  type TaskDisplayStatus,
} from '@/lib/monthly-task-status';
import { supabase } from '@/lib/supabase';
import { useSessionStore } from '@/stores/session.store';
import { colors, spacing } from '@/theme/design';

function navigateTask(router: ReturnType<typeof useRouter>, route: MonthlyTaskRoute) {
  if (route.kind === 'none') return;
  if (route.kind === 'upload') {
    router.push({
      pathname: '/upload',
      params: {
        uploadType: route.uploadType,
        ...(route.taxFlow ? { taxFlow: route.taxFlow } : {}),
      },
    });
    return;
  }
  router.push(route.pathname as '/closing');
}

export default function HomeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [monthlyFlowGuideOpen, setMonthlyFlowGuideOpen] = useState(false);
  const [filingFlowGuideOpen, setFilingFlowGuideOpen] = useState(false);
  const [payrollFlowGuideOpen, setPayrollFlowGuideOpen] = useState(false);
  const companyName = useSessionStore((s) => s.companyName);
  const corporationId = useSessionStore((s) => s.corporationId);
  const dismissedPaymentSetupPrompts = useSessionStore(
    (s) => s.dismissedPaymentSetupPrompts,
  );
  const dismissPaymentSetupPrompt = useSessionStore(
    (s) => s.dismissPaymentSetupPrompt,
  );
  const { year, month } = useMemo(() => currentYearMonth(), []);
  const calendar = useMemo(() => calendarYearMonth(), []);
  const calendarLabel = useMemo(
    () => formatMonthLabel(calendar.year, calendar.month),
    [calendar.year, calendar.month],
  );
  const ledgerMonthLabel = formatLedgerMonthLabel(month);
  const ledgerMonthLabelFull = formatMonthLabel(year, month);
  const seasonalFilingItems = useMemo(() => resolveSeasonalFilingObligations(), []);
  const simpleBusinessDef = getFilingObligationDef('simple_business_income');
  const payrollStatementDef = getFilingObligationDef('payroll_statement');
  const annualPayrollDef = getFilingObligationDef('annual_payroll');
  const payrollStatementSeason =
    payrollStatementDef?.enabled === true &&
    seasonalFilingItems.some((item) => item.id === 'payroll_statement');
  const annualPayrollSeason =
    annualPayrollDef?.enabled === true &&
    seasonalFilingItems.some((item) => item.id === 'annual_payroll');
  const employedTaxYear = employedIncomeTaxYearForFilingSeason();
  const vatFilingEnabled = useMemo(
    () => seasonalFilingItems.some((item) => item.id === 'vat' && item.enabled),
    [seasonalFilingItems],
  );

  const paymentStatementQuery = useQuery({
    queryKey: queryKeys.paymentStatementCurrent(),
    queryFn: getPaymentStatementCurrent,
    enabled: !!corporationId && simpleBusinessDef?.enabled === true,
  });

  const freelancerPaymentQuery = useQuery({
    queryKey: queryKeys.paymentStatementPaymentMonth(year, month),
    queryFn: () => getPaymentStatementForPaymentMonth(year, month),
    enabled: !!corporationId && simpleBusinessDef?.enabled === true,
  });

  const employedPaymentQuery = useQuery({
    queryKey: queryKeys.employedIncomePaymentStatement(employedTaxYear),
    queryFn: () => getEmployedIncomePaymentStatement(employedTaxYear),
    enabled: !!corporationId && payrollStatementSeason,
  });

  const insuranceTotalSalaryQuery = useQuery({
    queryKey: queryKeys.insuranceTotalSalary(employedTaxYear),
    queryFn: () => getInsuranceTotalSalary(employedTaxYear),
    enabled: !!corporationId && annualPayrollSeason,
  });

  const filingItems = useMemo(() => {
    const items = [...seasonalFilingItems];
    if (simpleBusinessDef?.enabled && paymentStatementQuery.data?.visible) {
      items.push(simpleBusinessDef);
    }
    return items;
  }, [
    seasonalFilingItems,
    simpleBusinessDef,
    paymentStatementQuery.data?.visible,
  ]);

  const summaryQuery = useQuery({
    queryKey: queryKeys.closingSummary(year, month),
    queryFn: () => getClosingMonthlySummary(year, month),
    enabled: !!corporationId,
  });

  const paymentSetupQuery = useQuery({
    queryKey: queryKeys.paymentSetup(corporationId),
    queryFn: getPaymentSetup,
    enabled: !!corporationId,
  });

  const payrollStatusQuery = useQuery({
    queryKey: queryKeys.payrollMonthStatus(year, month),
    queryFn: () => getPayrollMonthStatus(year, month),
    enabled: !!corporationId,
  });

  const payrollSetupQuery = useQuery({
    queryKey: queryKeys.payrollSetupStatus(),
    queryFn: getPayrollSetupStatus,
    enabled: !!corporationId,
  });

  const vatFilingQuery = useQuery({
    queryKey: queryKeys.vatFilingCurrent(),
    queryFn: getVatFilingCurrent,
    enabled: !!corporationId && vatFilingEnabled,
  });

  const refetchSummary = summaryQuery.refetch;
  const refetchPayrollStatus = payrollStatusQuery.refetch;
  const refetchVatFiling = vatFilingQuery.refetch;
  const refetchPaymentStatement = paymentStatementQuery.refetch;
  const refetchFreelancerPayment = freelancerPaymentQuery.refetch;
  const refetchEmployedPayment = employedPaymentQuery.refetch;
  const refetchInsuranceTotalSalary = insuranceTotalSalaryQuery.refetch;

  useFocusEffect(
    useCallback(() => {
      if (!corporationId) return;
      void refetchSummary();
      void refetchPayrollStatus();
      if (vatFilingEnabled) {
        void refetchVatFiling();
      }
      if (simpleBusinessDef?.enabled) {
        void refetchPaymentStatement();
        void refetchFreelancerPayment();
      }
      if (payrollStatementSeason) {
        void refetchEmployedPayment();
      }
      if (annualPayrollSeason) {
        void refetchInsuranceTotalSalary();
      }
    }, [
      corporationId,
      refetchSummary,
      refetchPayrollStatus,
      refetchVatFiling,
      refetchPaymentStatement,
      refetchFreelancerPayment,
      refetchEmployedPayment,
      refetchInsuranceTotalSalary,
      vatFilingEnabled,
      simpleBusinessDef?.enabled,
      payrollStatementSeason,
      annualPayrollSeason,
    ]),
  );

  const needsPaymentSetup =
    !!corporationId &&
    paymentSetupQuery.isSuccess &&
    paymentSetupQuery.data.bankAccounts.filter((b) => b.isActive).length === 0 &&
    paymentSetupQuery.data.cards.filter((c) => c.isActive && c.cardType === 'CREDIT')
      .length === 0 &&
    !dismissedPaymentSetupPrompts[corporationId];

  const reopenMutation = useMutation({
    mutationFn: () => postClosingMonthReopen(year, month),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['closing'] });
      Alert.alert(
        '마감 취소',
        data.alreadyOpen
          ? '이미 마감 전 상태입니다.'
          : `${month}월 장부 마감이 취소되었습니다. 누락된 자료를 추가할 수 있습니다.`,
      );
    },
    onError: (e: Error) => {
      const { title, message } = monthReopenBlockedAlert(e);
      Alert.alert(title, message);
    },
  });

  const closeMutation = useMutation({
    mutationFn: () => postClosingMonthClose(year, month),
    onSuccess: async (data) => {
      const summaryKey = queryKeys.closingSummary(year, month);
      queryClient.setQueryData<typeof summaryQuery.data>(summaryKey, (prev) =>
        prev
          ? {
              ...prev,
              isMonthClosed: true,
              displayStatus: 'MONTH_CLOSED',
              readinessStatus: 'CLOSABLE',
              canShowHomeCloseButton: false,
              canCloseMonth: false,
              closedAt: data.closedAt ?? prev.closedAt,
            }
          : prev,
      );
      await queryClient.invalidateQueries({ queryKey: ['closing'] });
      Alert.alert(
        '이번 달 마감 완료',
        data.alreadyClosed
          ? '이미 마감된 달입니다.'
          : `${month}월 장부 마감이 완료되었습니다.`,
      );
    },
    onError: (e: Error) => {
      Alert.alert('마감할 수 없습니다', e.message);
    },
  });

  const summary = summaryQuery.data;

  function handleMonthClosePress() {
    if (!summary || summary.isMonthClosed) return;
    Alert.alert(
      `${month}월 마감`,
      `${ledgerMonthLabelFull} 장부를 마감할까요?\n확정 후에는 ${ledgerMonthLabel}가 잠깁니다.`,
      [
        { text: '취소', style: 'cancel' },
        { text: '마감', onPress: () => closeMutation.mutate() },
      ],
    );
  }

  function handleMonthReopenPress() {
    if (!summary?.isMonthClosed) return;
    Alert.alert(
      `${month}월 마감 취소`,
      `${ledgerMonthLabelFull} 마감을 취소할까요?\n취소 후 업로드·수정이 다시 가능합니다.`,
      [
        { text: '닫기', style: 'cancel' },
        { text: '마감 취소', onPress: () => reopenMutation.mutate() },
      ],
    );
  }

  async function logout() {
    await supabase.auth.signOut();
    useSessionStore.getState().clearCorporation();
    router.replace('/(auth)/login');
  }

  function renderFiling(item: FilingObligationDef) {
    let status: FilingDisplayStatus = filingStatusForItem(item.enabled);
    let subtitle = item.subtitle;

    if (item.id === 'withholding' && item.enabled) {
      const ms = payrollStatusQuery.data;
      if (ms?.setupStatus === 'SETUP_REQUIRED') {
        status = 'NOT_STARTED';
        subtitle = '기초자료 등록이 필요해요';
      } else if (ms?.filingStatus === 'FILED') {
        status = 'COMPLETED';
        subtitle = '원천세 신고 완료';
      } else if (ms?.filingStatus === 'READY') {
        status = 'IN_PROGRESS';
        subtitle = '홈택스 입력값이 준비됐어요';
      } else {
        status = 'NOT_STARTED';
        subtitle = '이번 달 급여 확인이 필요해요';
      }
    }

    if (item.id === 'vat' && item.enabled) {
      const vf = vatFilingQuery.data;
      const seasonGuide = vf?.filing.filingDueGuide;
      if (vf?.filing.status === 'FILED') {
        status = 'COMPLETED';
        subtitle = seasonGuide ?? '부가세 신고 완료';
      } else if (vf?.filing.status === 'READY_TO_FILE') {
        status = 'IN_PROGRESS';
        subtitle = '홈택스 입력 후 신고 완료해 주세요';
      } else if (
        vf?.eligibility.status === 'NEED_DATA_COMPLETION' ||
        vf?.eligibility.status === 'NEED_EXPERT_REVIEW'
      ) {
        status = 'IN_PROGRESS';
        subtitle = '장부·자료 확인이 필요해요';
      } else if (vf?.filing.status === 'REVIEWING') {
        status = 'IN_PROGRESS';
        subtitle = '누락 종이계산서 확인이 필요해요';
      } else {
        status = 'NOT_STARTED';
        subtitle = seasonGuide ?? item.subtitle;
      }
    }

    if (item.id === 'simple_business_income' && item.enabled) {
      const ps = paymentStatementQuery.data;
      const filing = ps?.filing;
      if (filing?.status === 'FILED') {
        status = 'COMPLETED';
        subtitle = `${ps?.paymentMonthLabel ?? ''} 지급 — 신고 완료`;
      } else if (filing?.status === 'READY_TO_FILE') {
        status = 'IN_PROGRESS';
        subtitle = '홈택스 입력 후 신고 완료해 주세요';
      } else {
        status = 'NOT_STARTED';
        subtitle = `지난달(${ps?.paymentMonthLabel ?? ''}) 프리랜서·용역 지급 확인`;
      }
    }

    if (item.id === 'payroll_statement' && item.enabled) {
      const ep = employedPaymentQuery.data;
      if (ep?.filing?.status === 'FILED') {
        status = 'COMPLETED';
        subtitle = `${ep.taxYearLabel} 귀속 — 신고 완료`;
      } else if (ep?.filing?.status === 'READY_TO_FILE') {
        status = 'IN_PROGRESS';
        subtitle = '홈택스 입력 후 신고 완료해 주세요';
      } else if (!ep?.hasData) {
        status = 'NOT_STARTED';
        subtitle = 'FILED 급여대장이 없습니다';
      } else {
        status = 'NOT_STARTED';
        subtitle = `${ep.taxYearLabel} 귀속 · FILED ${ep.filedMonthCount}개월 · ${ep.aggregation.totals.employeeCount}명`;
      }
    }

    if (item.id === 'annual_payroll' && item.enabled) {
      const its = insuranceTotalSalaryQuery.data;
      if (its?.filing?.status === 'FILED') {
        status = 'COMPLETED';
        subtitle = `${its.fiscalYearLabel} 귀속 — 신고 완료`;
      } else if (its?.filing?.status === 'READY_TO_FILE') {
        status = 'IN_PROGRESS';
        subtitle = 'EDI 입력 후 신고 완료해 주세요';
      } else if (!its?.hasPayrollData) {
        status = 'NOT_STARTED';
        subtitle = 'FILED 급여대장이 없습니다';
      } else {
        status = 'NOT_STARTED';
        subtitle = `${its.fiscalYearLabel} 귀속 · FILED ${its.filedMonthCount}개월 · ${its.aggregation.totals.employeeCount}명`;
      }
    }

    const canPress = item.enabled;

    return (
      <FilingObligationRow
        key={item.id}
        title={item.title}
        subtitle={subtitle}
        status={status}
        onPress={
          canPress
            ? () => router.push(item.route as '/filing/withholding')
            : undefined
        }
      />
    );
  }

  function payrollExpenseStatus(): TaskDisplayStatus {
    const fs = payrollStatusQuery.data?.filingStatus;
    if (!fs || fs === 'NONE' || fs === 'DRAFT' || fs === 'READY') {
      return 'LOCKED';
    }
    const expenseStatus = payrollStatusQuery.data?.payrollExpenseStatus;
    if (expenseStatus === 'CONFIRMED') {
      return 'COMPLETED';
    }
    return 'IN_PROGRESS';
  }

  function renderPayrollExpenseTask(task: MonthlyTaskDef) {
    const status = payrollExpenseStatus();
    return (
      <MonthlyTaskRow
        key={task.id}
        order={task.order}
        title={task.title}
        status={status}
        onPress={() => router.push('/payroll/expense' as '/closing')}
      />
    );
  }

  function renderPayrollSectionRow(
    title: string,
    subtitle: string,
    onPress: () => void,
  ) {
    return (
      <Pressable
        key={title}
        style={({ pressed }) => [styles.payrollRow, pressed && styles.payrollRowPressed]}
        onPress={onPress}
      >
        <View style={styles.payrollRowBody}>
          <Text style={styles.payrollRowTitle}>{title}</Text>
          <Text style={styles.payrollRowSubtitle}>{subtitle}</Text>
        </View>
        <Text style={styles.payrollRowChevron}>›</Text>
      </Pressable>
    );
  }

  function renderTask(task: MonthlyTaskDef) {
    if (task.id === 'payroll_expense') {
      return renderPayrollExpenseTask(task);
    }

    const summary = summaryQuery.data;
    const monthClosed = isLedgerMonthClosed(summary);
    const status: TaskDisplayStatus = taskStatusForMonth(
      task.id,
      summary,
      task.enabled,
    );
    const canPress =
      task.route.kind !== 'none' &&
      isTaskPressable(task.id, summary, task.enabled);
    const showClosedUploadHint =
      monthClosed &&
      (isUploadTaskId(task.id) ||
        ((task.id === 'card_sales_upload' ||
          task.id === 'cash_receipt_purchase') &&
          status === 'NOT_STARTED'));
    const showBankLockedHint =
      task.id === 'bank_upload' && status === 'LOCKED' && !monthClosed;

    function handleTaskPress() {
      if (showClosedUploadHint) {
        Alert.alert(
          '마감된 달입니다',
          `${month}월 장부가 마감되었습니다.\n누락된 자료를 추가하려면 하단에서 마감을 취소해 주세요.`,
        );
        return;
      }
      if (showBankLockedHint) {
        Alert.alert('통장 업로드 대기', bankUploadLockMessage(summary));
        return;
      }
      if (canPress) navigateTask(router, task.route);
    }

    return (
      <MonthlyTaskRow
        key={task.id}
        order={task.order}
        title={task.title}
        status={status}
        uploadCheck={uploadCheckStateForTask(task.id, summary)}
        onPress={
          showClosedUploadHint || showBankLockedHint || canPress
            ? handleTaskPress
            : undefined
        }
      />
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'START TAX' }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <View style={styles.companyRow}>
          <Text style={styles.company} numberOfLines={1}>
            {companyName ?? '회사'}
          </Text>
          <Text style={styles.month}>{calendarLabel}</Text>
        </View>

      {summaryQuery.isLoading ? (
        <ActivityIndicator style={styles.loader} color={colors.primary} />
      ) : summaryQuery.isError ? (
        <Text style={styles.errorHint}>
          상태를 불러오지 못했습니다. 아래 항목은 그대로 진행할 수 있습니다.
        </Text>
      ) : null}

      {filingItems.length > 0 ? (
        <SurfaceCard style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionTitle}>신고</Text>
              <Pressable
                hitSlop={10}
                onPress={() => setFilingFlowGuideOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="신고 사용 안내"
                style={styles.sectionInfoButton}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>
          </View>
          <View style={styles.taskList}>{filingItems.map(renderFiling)}</View>
        </SurfaceCard>
      ) : null}

      {needsPaymentSetup ? (
        <SurfaceCard style={styles.sectionCard}>
          <Text style={styles.setupTitle}>법인 통장·카드 등록이 필요해요</Text>
          <Text style={styles.setupSubtitle}>
            {CORPORATE_ACCOUNTS_HOME_PROMPT} 한 번만 등록하면 이후 업로드가
            수월합니다.
          </Text>
          <PrimaryButton
            title={CORPORATE_ACCOUNTS_SHORT_LABEL}
            onPress={() => router.push('/payment-setup' as '/closing')}
            style={styles.setupButton}
          />
          <Pressable
            onPress={() => corporationId && dismissPaymentSetupPrompt(corporationId)}
          >
            <Text style={styles.setupDismiss}>나중에</Text>
          </Pressable>
        </SurfaceCard>
      ) : null}

      <SurfaceCard style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>이번 달 할 일</Text>
            <Pressable
              hitSlop={10}
              onPress={() => setMonthlyFlowGuideOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="할 일 순서 안내"
              style={styles.sectionInfoButton}
            >
              <Ionicons
                name="information-circle-outline"
                size={20}
                color={colors.textMuted}
              />
            </Pressable>
          </View>
          <Text style={styles.ledgerMonth}>{ledgerMonthLabel}</Text>
        </View>
        <View style={styles.taskList}>
          {LEDGER_MONTHLY_TASKS.map(renderTask)}
        </View>
        {summary?.isMonthClosed ? (
          <PrimaryButton
            title={`${month}월 마감 완료`}
            variant="secondary"
            loading={reopenMutation.isPending}
            disabled={reopenMutation.isPending}
            onPress={handleMonthReopenPress}
            style={styles.monthCloseButton}
          />
        ) : summary?.canShowHomeCloseButton ? (
          <PrimaryButton
            title={`${month}월 마감`}
            loading={closeMutation.isPending}
            disabled={closeMutation.isPending}
            onPress={handleMonthClosePress}
            style={styles.monthCloseButton}
          />
        ) : null}
      </SurfaceCard>

      <SurfaceCard style={styles.sectionCard}>
        <View style={styles.sectionTitleRow}>
          <Text style={styles.sectionTitle}>{PAYROLL_SECTION_COPY.title}</Text>
          <Pressable
            hitSlop={10}
            onPress={() => setPayrollFlowGuideOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="급여 사용 안내"
            style={styles.sectionInfoButton}
          >
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={colors.textMuted}
            />
          </Pressable>
        </View>
        <View style={styles.taskList}>
          {renderPayrollSectionRow(
            PAYROLL_SECTION_COPY.setupRowTitle,
            payrollSetupQuery.data?.status === 'SETUP_DONE'
              ? '등록 완료'
              : '대표·직원 기본급·보험 설정',
            () =>
              router.push({
                pathname: '/payroll/setup',
                params: { from: 'home' },
              } as unknown as '/closing'),
          )}
          {renderPayrollSectionRow(
            PAYROLL_SECTION_COPY.issuedRowTitle,
            '원천세 신고 완료한 달 목록',
            () => router.push('/payroll/issued' as '/closing'),
          )}
          {renderPayrollSectionRow(
            PAYROLL_SECTION_COPY.freelancerRowTitle,
            freelancerPaymentRowSubtitle({
              lineCount: freelancerPaymentQuery.data?.lineCount ?? 0,
              totalPayment: freelancerPaymentQuery.data?.totalPayment ?? '0',
              filingStatus: freelancerPaymentQuery.data?.filing?.status ?? null,
            }),
            () =>
              router.push({
                pathname: '/payroll/freelancer-payments',
                params: { year: String(year), month: String(month) },
              } as unknown as '/closing'),
          )}
        </View>
      </SurfaceCard>

      <SurfaceCard compact style={styles.devSection}>
        <Text style={styles.sectionTitle}>설정</Text>
        <PrimaryButton
          title={CORPORATE_ACCOUNTS_SHORT_LABEL}
          variant="secondary"
          onPress={() => router.push('/payment-setup' as '/closing')}
        />
        <PrimaryButton
          title="회사 정보"
          variant="secondary"
          onPress={() => router.push('/company' as '/closing')}
        />
        <PrimaryButton title="로그아웃" variant="danger" onPress={logout} />
      </SurfaceCard>
      <MonthlyTasksFlowGuideSheet
        visible={monthlyFlowGuideOpen}
        onClose={() => setMonthlyFlowGuideOpen(false)}
      />
      <FilingSectionFlowGuideSheet
        visible={filingFlowGuideOpen}
        onClose={() => setFilingFlowGuideOpen(false)}
      />
      <PayrollSectionFlowGuideSheet
        visible={payrollFlowGuideOpen}
        onClose={() => setPayrollFlowGuideOpen(false)}
      />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.screen, paddingBottom: 40 },
  companyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 20,
  },
  company: {
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
  },
  month: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textMuted,
  },
  loader: { marginVertical: 24 },
  errorHint: {
    fontSize: 13,
    color: colors.warnText,
    marginBottom: 12,
    lineHeight: 18,
  },
  sectionCard: { marginBottom: spacing.gap },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  sectionInfoButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ledgerMonth: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  sectionSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: 10,
    lineHeight: 18,
  },
  taskList: { gap: 4 },
  payrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 12,
  },
  payrollRowPressed: { backgroundColor: colors.primarySoft },
  payrollRowBody: { flex: 1, paddingRight: 8 },
  payrollRowTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  payrollRowSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 3,
    lineHeight: 18,
  },
  payrollRowChevron: {
    fontSize: 22,
    fontWeight: '300',
    color: colors.textMuted,
  },
  monthCloseButton: { marginTop: 12 },
  setupTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 6,
  },
  setupSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
    marginBottom: 12,
  },
  setupButton: { marginBottom: 8 },
  setupDismiss: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    textAlign: 'center',
    paddingVertical: 4,
  },
  devSection: { gap: 8 },
});
