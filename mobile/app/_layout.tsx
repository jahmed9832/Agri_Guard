import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api } from '../src/api/client';
import { CriticalAlertOverlay } from '../src/components/CriticalAlertOverlay';
import { SplashScreen } from '../src/components/SplashScreen';
import i18n from '../src/i18n';
import { useAppStore } from '../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../src/theme/tokens';
import { useRealtimeSocket } from '../src/ws/useRealtimeSocket';

const queryClient = new QueryClient();

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; msg: string }> {
  state = { hasError: false, msg: '' };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, msg: error?.message || 'Unexpected error' };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {}
  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, backgroundColor: '#0F172A', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginBottom: 8 }}>AgriGuard Recovered</Text>
          <Text style={{ color: '#94A3B8', fontSize: 13, textAlign: 'center', marginBottom: 20 }}>{this.state.msg}</Text>
          <Pressable
            onPress={() => this.setState({ hasError: false, msg: '' })}
            style={{ backgroundColor: Brand.green, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Reload App</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

function AppShell() {
  const darkMode = useAppStore((s) => s.darkMode);
  const language = useAppStore((s) => s.language);
  const hydrateToken = useAppStore((s) => s.hydrateToken);
  const setAuth = useAppStore((s) => s.setAuth);
  const theme = darkMode ? DarkTheme : LightTheme;

  const [booting, setBooting] = useState(true);

  useEffect(() => {
    let mounted = true;
    i18n.changeLanguage(language);

    // Show logo splash briefly (250ms) while waking/syncing cloud backend in background
    const splashTimer = setTimeout(() => {
      if (mounted) setBooting(false);
    }, 250);

    (async () => {
      await hydrateToken();
      // Wake Render immediately in parallel
      api.healthz().catch(() => {});
      if (!useAppStore.getState().token) {
        try {
          const guest = await api.guestSession();
          if (mounted) await setAuth(guest.access_token, guest.user_id, guest.name);
        } catch {
          // Retry once after 2.5s in case Render is waking from cold sleep
          setTimeout(async () => {
            if (!mounted || useAppStore.getState().token) return;
            try {
              const guest = await api.guestSession();
              if (mounted) await setAuth(guest.access_token, guest.user_id, guest.name);
            } catch {}
          }, 2500);
        }
      }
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
    <AppErrorBoundary>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AppShell />
        </QueryClientProvider>
      </SafeAreaProvider>
    </AppErrorBoundary>
  );
}
