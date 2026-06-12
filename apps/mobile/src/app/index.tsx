import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { initSupabaseClient } from '@/lib/supabase';
import { useSessionStore } from '@/stores/session.store';
import type { Session } from '@supabase/supabase-js';

export default function Index() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const corporationId = useSessionStore((s) => s.corporationId);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    initSupabaseClient().then((client) => {
      if (cancelled) return;

      client.auth.getSession().then(({ data }) => {
        if (!cancelled) setSession(data.session);
      });

      const { data: sub } = client.auth.onAuthStateChange((_event, next) => {
        if (!cancelled) setSession(next);
      });
      unsubscribe = () => sub.subscription.unsubscribe();
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  if (session === undefined) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!session) return <Redirect href="/(auth)/login" />;
  if (!corporationId) return <Redirect href="/(app)/company" />;
  return <Redirect href="/(app)/home" />;
}
