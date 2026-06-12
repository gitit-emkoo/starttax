import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { LogBox } from 'react-native';
import { initSupabaseClient } from '@/lib/supabase';

if (__DEV__) {
  LogBox.ignoreLogs([/Invalid Refresh Token/i, /Refresh Token Not Found/i]);
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 10_000 },
  },
});

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    initSupabaseClient()
      .then((client) => {
        if (cancelled) return client;

        const { data: sub } = client.auth.onAuthStateChange((event) => {
          queryClient.invalidateQueries();
          if (event === 'SIGNED_OUT') {
            router.replace('/(auth)/login');
          }
        });
        unsubscribe = () => sub.subscription.unsubscribe();

        return client.auth.getSession();
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [router]);

  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ headerShown: false }} />
    </QueryClientProvider>
  );
}
