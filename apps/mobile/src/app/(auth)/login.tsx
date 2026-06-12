import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { bootstrapUser } from '@/api/endpoints/users';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { initSupabaseClient } from '@/lib/supabase';
import { useSessionStore } from '@/stores/session.store';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function handleLogin() {
    setError(null);
    setLoading(true);
    try {
      const client = await initSupabaseClient();
      const { error: signError } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signError) throw signError;
      await bootstrapUser();
      const corporationId = useSessionStore.getState().corporationId;
      router.replace(
        corporationId ? '/(app)/home' : '/(app)/company',
      );
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Text style={styles.title}>StartTex</Text>
      <Text style={styles.sub}>거래 검토 MVP</Text>
      <TextInput
        style={styles.input}
        placeholder="이메일"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <TextInput
        style={styles.input}
        placeholder="비밀번호"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      <ErrorBanner error={error} />
      <PrimaryButton title="로그인" loading={loading} onPress={handleLogin} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#fff',
  },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 4 },
  sub: { fontSize: 14, color: '#64748b', marginBottom: 24 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    fontSize: 16,
  },
});
