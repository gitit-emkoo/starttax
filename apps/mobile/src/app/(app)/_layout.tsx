import { Redirect, Stack, useSegments } from 'expo-router';
import { useSessionStore } from '@/stores/session.store';

export default function AppLayout() {
  const corporationId = useSessionStore((s) => s.corporationId);
  const segments = useSegments() as unknown as string[];
  const onCompanyScreen = segments.includes('company');

  // company 화면에 있는데도 Redirect 하면 무한 루프 (Maximum update depth)
  if (!corporationId && !onCompanyScreen) {
    return <Redirect href="/company" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerBackTitle: '뒤로',
      }}
    />
  );
}
