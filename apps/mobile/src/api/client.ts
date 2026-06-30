import { initSupabaseClient } from '@/lib/supabase';
import type { ApiErrorBody, ApiResponse } from './types';

export class ApiError extends Error {
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(error: ApiErrorBody) {
    super(error.message);
    this.name = 'ApiError';
    this.code = error.code;
    this.details = error.details;
  }
}

let corporationId: string | null = null;

export function setApiCorporationId(id: string | null): void {
  corporationId = id;
}

export function getApiCorporationId(): string | null {
  return corporationId;
}

export function getBaseUrlForUpload(): string {
  return getBaseUrl();
}

function getBaseUrl(): string {
  const base = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!base) {
    throw new Error('EXPO_PUBLIC_API_URL 이 설정되지 않았습니다.');
  }
  return base.replace(/\/$/, '');
}

async function getAccessToken(): Promise<string | null> {
  const client = await initSupabaseClient();
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit & { skipCorpHeader?: boolean; isMultipart?: boolean } = {},
): Promise<T> {
  const token = await getAccessToken();
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string>),
  };

  if (!init.isMultipart && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (!init.skipCorpHeader && corporationId) {
    headers['X-Corporation-Id'] = corporationId;
  }

  const url = `${getBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message:
        '서버에 연결하지 못했습니다. PC와 폰이 같은 Wi‑Fi인지, apps/mobile/.env 의 API 주소(ipconfig IPv4)를 확인해주세요.',
    });
  }

  let body: ApiResponse<T>;
  try {
    body = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: '서버 응답을 해석할 수 없습니다.',
    });
  }

  if (!body.success || body.data === undefined) {
    const err = body.error ?? {
      code: 'VALIDATION_ERROR',
      message: body.message ?? '요청에 실패했습니다.',
    };
    throw new ApiError(err);
  }

  return body.data;
}
