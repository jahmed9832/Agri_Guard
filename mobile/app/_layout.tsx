import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api } from '../src/api/client';
import { CriticalAlertOverlay } from '../src/components/CriticalAlertOverlay';
import { SplashScreen } from '../src/components/SplashScreen';
import i18n from '../src/i18n';
import { useAppStore } from '../src/store/useAppStore';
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
  const [bootStatus, setBootStatus] = useState('Connecting to AgriGuard...');

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      i18n.changeLanguage(language);
      await hydrateToken();
      try {
        setBootStatus('Syncing real-time backend...');
        if (!useAppStore.getState().token) {
          const guest = await api.guestSession();
          await setAuth(guest.access_token, guest.user_id, guest.name);
        }
        const list = await api.listDevices();
        if (mounted) setDevices(list);
      } catch {
        if (mounted) setBootStatus('Offline / Local cache ready');
      } finally {
        setTimeout(() => {
          if (mounted) setBooting(false);
        }, 1100);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, []);

  useRealtimeSocket();

  if (booting) {
    return (
      <>
        <StatusBar style={darkMode ? 'light' : 'dark'} />
        <SplashScreen darkMode={darkMode} statusText={bootStatus} />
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
