import { useQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text } from 'react-native';
import { getEmployees } from '@/api/endpoints/employees';
import { ResignedEmployeeCard } from '@/components/payroll/ResignedEmployeeCard';
import { queryKeys } from '@/hooks/queries/keys';
import { partitionSetupEmployees } from '@/lib/payroll-setup-employees';
import { colors, spacing } from '@/theme/design';

export default function ResignedEmployeesScreen() {
  const employeesQuery = useQuery({
    queryKey: queryKeys.employees(),
    queryFn: getEmployees,
  });

  const resigned = partitionSetupEmployees(employeesQuery.data ?? []).resigned;

  return (
    <>
      <Stack.Screen options={{ title: '퇴사 직원' }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <Text style={styles.lead}>
          퇴사월 원천세(A02) 신고가 완료된 직원입니다. 현재 달 급여·원천세
          신고 대상이 아닙니다.
        </Text>

        {employeesQuery.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : resigned.length === 0 ? (
          <Text style={styles.empty}>퇴사 처리가 완료된 직원이 없습니다.</Text>
        ) : (
          resigned.map((employee) => (
            <ResignedEmployeeCard key={employee.id} employee={employee} />
          ))
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.screen, gap: spacing.gap, paddingBottom: 40 },
  lead: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  empty: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
});
