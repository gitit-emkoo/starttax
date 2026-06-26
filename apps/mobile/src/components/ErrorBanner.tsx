import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@/api/client';
import { detailHint, userMessageFromError } from '@/lib/errors';

const NETWORK_HINT =
  '서버에 연결하지 못했습니다. PC와 폰이 같은 Wi‑Fi인지, apps/mobile/.env 의 EXPO_PUBLIC_API_URL(ipconfig IPv4:3000/api/v1)을 확인해주세요.';

interface Props {
  error?: unknown;
  message?: string;
}

export function ErrorBanner({ error, message }: Props) {
  if (message) {
    return (
      <View style={styles.box}>
        <Text style={styles.text}>{message}</Text>
      </View>
    );
  }
  if (!error) return null;

  let errorMessage = '오류가 발생했습니다.';
  let hint: string | null = null;

  if (error instanceof ApiError) {
    errorMessage = userMessageFromError({
      code: error.code,
      message: error.message,
      details: error.details,
    });
    if (
      error.code === 'VALIDATION_ERROR' &&
      error.message.includes('서버에 연결')
    ) {
      errorMessage = NETWORK_HINT;
    }
    hint = detailHint({
      code: error.code,
      message: error.message,
      details: error.details,
    });
  } else if (error instanceof Error) {
    errorMessage = error.message;
  }

  return (
    <View style={styles.box}>
      <Text style={styles.text}>{errorMessage}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {__DEV__ && error instanceof ApiError ? (
        <Text style={styles.dev}>
          {error.code}
          {error.details?.message ? ` · ${String(error.details.message)}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: '#fdecea',
    borderColor: '#f5c6cb',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginVertical: 8,
  },
  text: { color: '#611a15', fontSize: 14 },
  hint: { color: '#611a15', fontSize: 11, marginTop: 6, opacity: 0.8 },
  dev: { color: '#999', fontSize: 10, marginTop: 4 },
});
