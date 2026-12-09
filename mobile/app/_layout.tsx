import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api } from '../src/api/client';
import { CriticalAlertOverlay } from '../src/components/CriticalAlertOverlay';
import { SplashScreen } from '../src/components/SplashScreen';
import i18n from '../src/i18n';
import { DEFAULT_DEVICE_ID, useAppStore } from '../src/store/useAppStore';
import { DarkTheme, LightTheme } from '../src/theme/tokens';
import { useRealtimeSocket } from '../src/ws/useRealtimeSocket';

const queryClient = new QueryClient();

function AppShell() {
  const darkMode = useAppStore((s) => s.darkMode);
  const language = useAppStore((s) => s.language);
  const hydrateToken = useAppStore((s) => s.hydrateToken);
  const setAuth = useAppStore((s) => s.setAuth);
  const setDevices = useAppStore((s) => s.setDevices);
  const theme = darkMode ? DarkTheme : LightTheme;

  const [booting, setBooting] = useState(true);

  useEffect(() => {
    let mounted = true;
    i18n.changeLanguage(language);

    // Show logo splash briefly (450ms) while syncing backend in background (never blocks UI)
    const splashTimer = setTimeout(() => {
      if (mounted) setBooting(false);
    }, 450);

    (async () => {
      await hydrateToken();
      try {
        const guest = await api.guestSession();
        await setAuth(guest.access_token, guest.user_id, guest.name);
        let list = await api.listDevices();
        if (!list.some((d) => d.id === DEFAULT_DEVICE_ID)) {
          await api.claimDevice(DEFAULT_DEVICE_ID, 'AgriGuard').catch(() => {});
          list = await api.listDevices();
        }
        if (mounted) setDevices(list);
      } catch {}
    })();

    return () => {
      mounted = false;
      clearTimeout(splashTimer);
    };
  }, []);

  useRealtimeSocket();

  if (booting) {
    return (
      <>
        <StatusBar style={darkMode ? 'light' : 'dark'} />
        <SplashScreen darkMode={darkMode} statusText="Starting AgriGuard..." />
      </>
    );
  }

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
        <Stack.Screen name="onboarding" options={{ title: 'Connect Device' }} />
        <Stack.Screen name="device/[id]" options={{ title: 'AgriGuard Monitor' }} />
      </Stack>
      <CriticalAlertOverlay />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AppShell />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
