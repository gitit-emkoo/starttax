import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  autoClassifyUploadJob,
  getParserJobStatus,
  resolveDuplicateUpload,
} from '@/api/endpoints/uploads';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { PARSER_JOB_STATUS_LABEL } from '@/constants/uploadTypes';
import { queryKeys } from '@/hooks/queries/keys';

const POLL_STATUSES = new Set(['PENDING', 'PROCESSING']);
const DONE_STATUSES = new Set(['COMPLETED', 'COMPLETED_WITH_ERRORS']);

export default function UploadJobScreen() {
  const { jobId, taxFlow } = useLocalSearchParams<{
    jobId: string;
    taxFlow?: string;
  }>();
  const isSalesUpload = taxFlow === 'sales';
  const router = useRouter();
  const queryClient = useQueryClient();
  const classifiedJobRef = useRef<string | null>(null);

  const jobQuery = useQuery({
    queryKey: queryKeys.parserJob(jobId ?? ''),
    queryFn: () => getParserJobStatus(jobId!),
    enabled: !!jobId,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status && POLL_STATUSES.has(status)) return 2000;
      return false;
    },
  });

  const job = jobQuery.data;

  const resolveMutation = useMutation({
    mutationFn: (resolution: 'REPLACE_WITH_NEW' | 'KEEP_EXISTING') =>
      resolveDuplicateUpload(job!.uploadId, resolution),
    onSuccess: () => {
      classifiedJobRef.current = null;
      jobQuery.refetch();
    },
  });

  const classifyMutation = useMutation({
    mutationFn: () => autoClassifyUploadJob(jobId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions', 'review'] });
      queryClient.invalidateQueries({ queryKey: ['closing'] });
    },
  });

  useEffect(() => {
    if (!jobId || !job) return;
    if (!DONE_STATUSES.has(job.status)) return;
    if ((job.parsedRows ?? 0) < 1) return;
    if (classifiedJobRef.current === jobId) return;
    classifiedJobRef.current = jobId;
    classifyMutation.mutate();
  }, [jobId, job?.status, job?.parsedRows]);

  if (!jobId) {
    return (
      <View style={styles.container}>
        <Text>jobId가 없습니다.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>업로드 Job</Text>
      <Text style={styles.mono}>ID: {jobId}</Text>

      {jobQuery.isLoading && !job ? (
        <Text style={styles.row}>불러오는 중…</Text>
      ) : null}

      {job ? (
        <>
          <Text style={styles.status}>
            {PARSER_JOB_STATUS_LABEL[job.status] ?? job.status}
          </Text>
          <Text style={styles.row}>파싱 행: {job.parsedRows ?? '-'} / 실패: {job.failedRows ?? '-'}</Text>
          <Text style={styles.row}>업로드 상태: {job.uploadStatus}</Text>
          {classifyMutation.isPending && !isSalesUpload ? (
            <Text style={styles.row}>검토 준비 중(자동분류)…</Text>
          ) : null}
          {isSalesUpload && job.status === 'COMPLETED' ? (
            <Text style={styles.row}>매출 검토 질문이 준비되었습니다.</Text>
          ) : null}
          {classifyMutation.isSuccess && !isSalesUpload ? (
            <Text style={styles.row}>
              검토 대기 전환: {classifyMutation.data.classified}건
            </Text>
          ) : null}
          <ErrorBanner error={classifyMutation.error} />

          {job.status === 'DUPLICATE_CANDIDATE' ? (
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>중복 가능 파일</Text>
              <Text style={styles.noticeBody}>
                같은 기간·건수·금액 합계의 카드 내역이 이미 있습니다. 아래에서
                처리 방식을 선택하세요.
              </Text>
              <PrimaryButton
                title="새 파일로 다시 파싱 (교체)"
                loading={resolveMutation.isPending}
                onPress={() =>
                  resolveMutation.mutate('REPLACE_WITH_NEW')
                }
              />
              <PrimaryButton
                title="기존 파일 유지 (새 업로드 취소)"
                variant="secondary"
                loading={resolveMutation.isPending}
                onPress={() => resolveMutation.mutate('KEEP_EXISTING')}
              />
              <ErrorBanner error={resolveMutation.error} />
            </View>
          ) : null}

          {job.status === 'FAILED' ? (
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>실패 상세</Text>
              <Text style={styles.monoSmall}>
                {JSON.stringify(job.errorDetails, null, 2)}
              </Text>
            </View>
          ) : null}

          {job.status === 'COMPLETED' ||
          job.status === 'COMPLETED_WITH_ERRORS' ? (
            <PrimaryButton
              title={
                isSalesUpload ? '매출 세금계산서 검토로' : '거래 검토 리스트로'
              }
              disabled={classifyMutation.isPending && !isSalesUpload}
              onPress={() =>
                router.replace(
                  isSalesUpload ? '/(app)/sales-review' : '/(app)/transactions',
                )
              }
            />
          ) : null}
        </>
      ) : null}

      <PrimaryButton
        title="새로고침"
        variant="secondary"
        onPress={() => jobQuery.refetch()}
      />
      <PrimaryButton
        title="홈"
        variant="secondary"
        onPress={() => router.replace('/(app)/home')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: '#fff' },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  status: { fontSize: 22, fontWeight: '600', marginVertical: 12, color: '#1e40af' },
  row: { fontSize: 14, marginBottom: 6 },
  mono: { fontFamily: 'monospace', fontSize: 11, color: '#64748b' },
  monoSmall: { fontFamily: 'monospace', fontSize: 10 },
  notice: {
    backgroundColor: '#fffbeb',
    padding: 12,
    borderRadius: 8,
    marginVertical: 12,
  },
  noticeTitle: { fontWeight: '700', marginBottom: 6 },
  noticeBody: { fontSize: 13, lineHeight: 20 },
});
