import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const REFRESH_TOKEN_ERROR = /refresh token/i;

if (!url || !anonKey) {
  console.warn(
    '[StartTex] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY 가 설정되지 않았습니다.',
  );
}

function authStorageKey(): string | null {
  if (!url) return null;
  try {
    const ref = new URL(url).hostname.split('.')[0];
    return ref ? `sb-${ref}-auth-token` : null;
  } catch {
    return null;
  }
}

/** 서버에 없는 refresh token 등 깨진 세션을 미리 제거해 LogBox 오류를 방지 */
export async function repairStaleAuthStorage(): Promise<void> {
  const key = authStorageKey();
  if (!key) return;

  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return;

    const parsed = JSON.parse(raw) as {
      refresh_token?: string | null;
      expires_at?: number | null;
      currentSession?: {
        refresh_token?: string | null;
        expires_at?: number | null;
      };
    };

    const session = parsed.currentSession ?? parsed;
    const refreshToken = session.refresh_token;
    const expiresAt = session.expires_at;

    const missingRefresh = !refreshToken || refreshToken.trim().length === 0;
    const longExpired =
      typeof expiresAt === 'number' &&
      expiresAt * 1000 < Date.now() - 7 * 24 * 60 * 60 * 1000;

    if (missingRefresh || longExpired) {
      await AsyncStorage.multiRemove([key, `${key}-user`]);
    }
  } catch {
    await AsyncStorage.multiRemove([key, `${key}-user`]);
  }
}

export function isInvalidRefreshTokenError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const message =
    'message' in error && typeof error.message === 'string'
      ? error.message
      : String(error);
  return REFRESH_TOKEN_ERROR.test(message);
}

let client: SupabaseClient | null = null;
let initPromise: Promise<SupabaseClient> | null = null;

export async function initSupabaseClient(): Promise<SupabaseClient> {
  if (client) return client;
  if (!initPromise) {
    initPromise = (async () => {
      await repairStaleAuthStorage();

      const originalConsoleError = console.error;
      console.error = (...args: unknown[]) => {
        const first = args[0];
        if (isInvalidRefreshTokenError(first)) {
          return;
        }
        originalConsoleError(...args);
      };

      try {
        client = createClient(url ?? '', anonKey ?? '', {
          auth: {
            storage: AsyncStorage,
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: false,
          },
        });

        const { error } = await client.auth.getSession();
        if (error && isInvalidRefreshTokenError(error)) {
          await client.auth.signOut({ scope: 'local' });
        }
      } finally {
        console.error = originalConsoleError;
      }

      return client!;
    })();
  }
  return initPromise;
}

function requireClient(): SupabaseClient {
  if (!client) {
    throw new Error(
      'Supabase가 아직 초기화되지 않았습니다. initSupabaseClient()를 먼저 호출하세요.',
    );
  }
  return client;
}

/** _layout에서 initSupabaseClient() 완료 후 사용 */
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    const value = Reflect.get(requireClient(), prop, receiver);
    if (typeof value === 'function') {
      return value.bind(requireClient());
    }
    return value;
  },
});
