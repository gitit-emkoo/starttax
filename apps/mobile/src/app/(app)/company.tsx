import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { createCompany, getCompanyMe } from '@/api/endpoints/companies';
import { ErrorBanner } from '@/components/ErrorBanner';
import { LocalTaxRegionPicker } from '@/components/LocalTaxRegionPicker';
import { PrimaryButton } from '@/components/PrimaryButton';
import { formatLocalTaxSigungu, isLocalTaxSigunguRequired, listLocalTaxSido, listLocalTaxSigungu } from '@/lib/local-tax-regions.util';
import { queryKeys } from '@/hooks/queries/keys';
import { useSessionStore } from '@/stores/session.store';

export default function CompanyScreen() {
  const router = useRouter();
  const setCorporation = useSessionStore((s) => s.setCorporation);
  const corporationId = useSessionStore((s) => s.corporationId);
  const [name, setName] = useState('');
  const [representativeName, setRepresentativeName] = useState('');
  const [businessNumber, setBusinessNumber] = useState('');
  const [localTaxSigungu, setLocalTaxSigungu] = useState(() => {
    const sido = listLocalTaxSido()[0] ?? '';
    if (!isLocalTaxSigunguRequired(sido)) return sido;
    const sigungu = listLocalTaxSigungu(sido)[0] ?? '';
    return formatLocalTaxSigungu(sido, sigungu);
  });
  const [manualId, setManualId] = useState(corporationId ?? '');

  const meQuery = useQuery({
    queryKey: queryKeys.companyMe,
    queryFn: getCompanyMe,
    enabled: !!corporationId,
    retry: false,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createCompany({
        name: name.trim(),
        localTaxSigungu,
        businessNumber: businessNumber.trim() || undefined,
        representativeName: representativeName.trim() || undefined,
      }),
    onSuccess: (data) => {
      setCorporation(data.id, data.name);
      router.replace('/(app)/payment-setup');
    },
  });

  function applyManualId() {
    const id = manualId.trim();
    if (!id) return;
    setCorporation(id, null);
    meQuery.refetch();
  }

  if (meQuery.isLoading && corporationId) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (meQuery.isSuccess && meQuery.data) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>회사 정보</Text>
        <Text style={styles.row}>이름: {meQuery.data.companyName}</Text>
        <Text style={styles.row}>ID: {meQuery.data.companyId}</Text>
        {meQuery.data.businessNumber ? (
          <Text style={styles.row}>사업자번호: {meQuery.data.businessNumber}</Text>
        ) : null}
        <Text style={styles.row}>결산: {meQuery.data.closingStatus}</Text>
        <PrimaryButton
          title="홈으로"
          onPress={() => router.replace('/(app)/home')}
        />
        <PrimaryButton
          title="다른 회사 ID로 변경"
          variant="secondary"
          onPress={() => {
            useSessionStore.getState().clearCorporation();
          }}
        />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Text style={styles.title}>회사 선택</Text>
      <Text style={styles.hint}>
        기존 corporation ID가 있으면 입력 후 「불러오기」. 없으면 새로 만드세요.
      </Text>

      <TextInput
        style={styles.input}
        placeholder="Corporation ID (cuid)"
        value={manualId}
        onChangeText={setManualId}
        autoCapitalize="none"
      />
      <PrimaryButton title="불러오기" onPress={applyManualId} />
      <ErrorBanner error={meQuery.error} />

      <Text style={styles.divider}>— 또는 새 회사 —</Text>
      <TextInput
        style={styles.input}
        placeholder="회사명"
        value={name}
        onChangeText={setName}
      />
      <TextInput
        style={styles.input}
        placeholder="대표 이름 (선택, 없으면 「대표」)"
        value={representativeName}
        onChangeText={setRepresentativeName}
      />
      <TextInput
        style={styles.input}
        placeholder="사업자번호 (선택)"
        value={businessNumber}
        onChangeText={setBusinessNumber}
      />
      <Text style={styles.fieldLabel}>지방세 관할 (시·도 → 시·군·구)</Text>
      <LocalTaxRegionPicker
        value={localTaxSigungu}
        onChange={setLocalTaxSigungu}
      />
      <ErrorBanner error={createMutation.error} />
      <PrimaryButton
        title="회사 생성"
        loading={createMutation.isPending}
        onPress={() => createMutation.mutate()}
        disabled={!name.trim() || !localTaxSigungu.trim()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  scrollContent: { padding: 20, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 22, fontWeight: '700', marginBottom: 12 },
  hint: { fontSize: 13, color: '#64748b', marginBottom: 16 },
  row: { fontSize: 15, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
  },
  divider: { textAlign: 'center', marginVertical: 16, color: '#94a3b8' },
  fieldLabel: { fontSize: 14, fontWeight: '600', marginBottom: 8, color: '#334155' },
});
