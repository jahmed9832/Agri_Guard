import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { CriticalAlertOverlay } from '../src/components/CriticalAlertOverlay';
import i18n from '../src/i18n';
import { useAppStore } from '../src/store/useAppStore';
import { DarkTheme, LightTheme } from '../src/theme/tokens';
import { useRealtimeSocket } from '../src/ws/useRealtimeSocket';

const queryClient = new QueryClient();

function AppShell() {
  const darkMode = useAppStore((s) => s.darkMode);
  const language = useAppStore((s) => s.language);
  const hydrateToken = useAppStore((s) => s.hydrateToken);
  const theme = darkMode ? DarkTheme : LightTheme;

  useEffect(() => {
    hydrateToken();
    i18n.changeLanguage(language);
  }, []);

  useRealtimeSocket();

  return (
    <>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.card },
          headerTintColor: theme.text,
          contentStyle: { backgroundColor: theme.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ title: 'AgriGuard Setup' }} />
        <Stack.Screen name="device/[id]" options={{ title: 'Device Monitor' }} />
      </Stack>
      <CriticalAlertOverlay />
    </>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  );
}
