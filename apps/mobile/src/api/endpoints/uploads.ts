import * as FileSystem from 'expo-file-system/legacy';
import { initSupabaseClient } from '@/lib/supabase';
import { ApiError } from '../client';
import { getApiCorporationId, getBaseUrlForUpload } from '../client';
import type { ParserJobStatusData, UploadResult, UploadType } from '../types';
import { apiRequest } from '../client';

function mimeForFile(name: string, mimeType: string | null): string {
  if (mimeType) return mimeType;
  const lower = name.toLowerCase();
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) {
    return 'application/vnd.ms-excel';
  }
  if (lower.endsWith('.csv')) {
    return 'text/csv';
  }
  return 'application/octet-stream';
}

/** React Native fetch + FormData 는 xlsx에서 Network request failed 가 자주 남 → uploadAsync 사용 */
export async function uploadTransactionFile(
  uploadType: UploadType,
  file: { uri: string; name: string; mimeType: string | null },
  options?: {
    corporationBankAccountId?: string;
    corporationPaymentCardId?: string;
    taxInvoiceDirection?: 'PURCHASE' | 'SALES';
  },
): Promise<UploadResult> {
  const client = await initSupabaseClient();
  const { data: session } = await client.auth.getSession();
  const token = session.session?.access_token;
  const corporationId = getApiCorporationId();

  if (!token) {
    throw new ApiError({
      code: 'UNAUTHORIZED',
      message: '로그인이 필요합니다.',
    });
  }
  if (!corporationId) {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: '회사를 먼저 선택해주세요.',
    });
  }

  const url = `${getBaseUrlForUpload()}/transactions/upload`;
  const type = mimeForFile(file.name, file.mimeType);

  const result = await FileSystem.uploadAsync(url, file.uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    fieldName: 'file',
    mimeType: type,
    parameters: {
      upload_type: uploadType,
      ...(options?.corporationBankAccountId
        ? { corporation_bank_account_id: options.corporationBankAccountId }
        : {}),
      ...(options?.corporationPaymentCardId
        ? { corporation_payment_card_id: options.corporationPaymentCardId }
        : {}),
      ...(options?.taxInvoiceDirection
        ? { tax_invoice_direction: options.taxInvoiceDirection }
        : {}),
    },
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Corporation-Id': corporationId,
    },
  });

  if (result.status < 200 || result.status >= 300) {
    let message = `업로드 실패 (HTTP ${result.status})`;
    try {
      const body = JSON.parse(result.body) as {
        error?: { message?: string; code?: string };
        message?: string;
      };
      message = body.error?.message ?? body.message ?? message;
      throw new ApiError({
        code: body.error?.code ?? 'VALIDATION_ERROR',
        message,
      });
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError({ code: 'VALIDATION_ERROR', message });
    }
  }

  const body = JSON.parse(result.body) as {
    success: boolean;
    data?: UploadResult;
    error?: { code: string; message: string };
  };

  if (!body.success || !body.data) {
    throw new ApiError(
      body.error ?? {
        code: 'VALIDATION_ERROR',
        message: '업로드 응답을 처리할 수 없습니다.',
      },
    );
  }

  return body.data;
}

export function getParserJobStatus(jobId: string): Promise<ParserJobStatusData> {
  return apiRequest<ParserJobStatusData>(`/uploads/jobs/${jobId}`);
}

export function autoClassifyUploadJob(jobId: string): Promise<{
  classified: number;
  failed: number;
}> {
  return apiRequest(`/uploads/jobs/${jobId}/auto-classify`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export type DuplicateResolution =
  | 'KEEP_EXISTING'
  | 'REPLACE_WITH_NEW'
  | 'KEEP_BOTH';

export function resolveDuplicateUpload(
  uploadId: string,
  resolution: DuplicateResolution,
): Promise<{ message: string }> {
  return apiRequest(`/uploads/${uploadId}/resolve-duplicate`, {
    method: 'POST',
    body: JSON.stringify({ resolution }),
  });
}
