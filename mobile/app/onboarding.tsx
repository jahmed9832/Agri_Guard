import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api/client';
import { DEFAULT_DEVICE_ID, useAppStore } from '../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../src/theme/tokens';

export default function ConnectDeviceScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const darkMode = useAppStore((s) => s.darkMode);
  const theme = darkMode ? DarkTheme : LightTheme;

  const setAuth = useAppStore((s) => s.setAuth);
  const setDevices = useAppStore((s) => s.setDevices);
  const setLocalMode = useAppStore((s) => s.setLocalMode);
  const ingestTelemetry = useAppStore((s) => s.ingestTelemetry);
  const apiUrl = useAppStore((s) => s.apiUrl);
  const deviceKey = useAppStore((s) => s.deviceKey);

  const [deviceId, setDeviceId] = useState(DEFAULT_DEVICE_ID);
  const [deviceName, setDeviceName] = useState('AgriGuard');
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();

  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [busy, setBusy] = useState(false);

  const ensureSession = async () => {
    if (!useAppStore.getState().token) {
      const guest = await api.guestSession();
      await setAuth(guest.access_token, guest.user_id, guest.name);
    }
  };

  const upsertLocalDevice = (st: any) => {
    const realId = st?.id || deviceId.trim() || DEFAULT_DEVICE_ID;
    const realName = st?.name || deviceName.trim() || 'AgriGuard';
    const existing = useAppStore.getState().devices;
    const next = [
      {
        id: realId,
        name: realName,
        fw: st?.fw || '4.3.3',
        online: true,
        last_seen: new Date().toISOString(),
        cfg_version: st?.cfg_version ?? 1,
        active_profile_idx: st?.profile?.idx ?? 0,
      },
      ...existing.filter((d) => d.id !== realId),
    ];
    setDevices(next);
    ingestTelemetry(realId, st);
    return realId;
  };

  const handleClaim = async () => {
    if (busy || !deviceId.trim()) return;
    setBusy(true);
    try {
      await ensureSession();
      await api.claimDevice(deviceId.trim(), deviceName.trim() || undefined);
      const list = await api.listDevices();
      setDevices(list);
      setLocalMode(false);
      router.replace('/(tabs)');
    } catch (cloudErr: any) {
      // If phone is on ESP32 hotspot (no internet), pair directly with 192.168.4.1
      try {
        const st = await api.localGetStatus('192.168.4.1');
        const realId = upsertLocalDevice(st);
        setDeviceId(realId);
        setLocalMode(true, '192.168.4.1');
        Alert.alert(
          'Connected Locally ✓',
          `Paired with ${realId} at 192.168.4.1. Live sensor data is streaming now! Switch phone back to normal Wi-Fi / Mobile Data anytime for Cloud sync.`,
          [{ text: 'OK', onPress: () => router.replace('/(tabs)') }]
        );
      } catch {
        Alert.alert(
          'Connect Error',
          `${cloudErr?.message || 'Failed to connect'}\n\nIf you are on AgriGuard hotspot without internet, make sure ESP32 is powered on; otherwise switch phone to Wi-Fi / Mobile Data with internet.`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendLocalWifi = async () => {
    if (busy) return;
    if (!wifiSsid.trim()) {
      Alert.alert('Wi-Fi SSID Required', 'Please enter your Wi-Fi network name (SSID).');
      return;
    }
    setBusy(true);
    try {
      const via = await api.sendWifiToDevice(
        deviceId.trim() || DEFAULT_DEVICE_ID,
        wifiSsid.trim(),
        wifiPass,
        apiUrl,
        '192.168.4.1',
        deviceKey
      );
      if (via === 'local') {
        const st = await api.localGetStatus('192.168.4.1').catch(() => null);
        if (st?.id) {
          const realId = upsertLocalDevice(st);
          setDeviceId(realId);
        }
        Alert.alert(
          'Wi-Fi Saved ✓',
          `ESP32 is connecting to "${wifiSsid.trim()}" and syncing with Cloud backend.\n\nNext: Switch your phone back to your normal Wi-Fi / Mobile Data, or tap "Connect Device" below to view locally right now.`
        );
      } else {
        Alert.alert(
          'Sent via Cloud ✓',
          `Command sent to "${deviceId.trim() || DEFAULT_DEVICE_ID}" to switch to "${wifiSsid.trim()}".`
        );
      }
    } catch (e: any) {
      Alert.alert(
        'Send Failed',
        `${e?.message || 'Could not reach ESP32'}\n\nTip: Connect phone Wi-Fi to "AgriGuard-XXXX" (password: agriguard123) and turn off mobile data before tapping Send.`
      );
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { backgroundColor: theme.cardAlt, color: theme.text, borderColor: theme.border }];

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.bg }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 24) + 32 }}
      >
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.h2, { color: theme.text }]}>{t('onboarding.pair_title')}</Text>
        <TextInput
          style={inputStyle}
          placeholder={t('onboarding.device_id')}
          placeholderTextColor={theme.textMuted}
          value={deviceId}
          onChangeText={setDeviceId}
          autoCapitalize="characters"
        />
        <TextInput
          style={inputStyle}
          placeholder="Device Name (e.g. ColdBox-01)"
          placeholderTextColor={theme.textMuted}
          value={deviceName}
          onChangeText={setDeviceName}
        />

        {scanning && permission?.granted && (
          <View style={{ height: 200, borderRadius: 12, overflow: 'hidden', marginBottom: 12 }}>
            <CameraView
              style={{ flex: 1 }}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                setScanning(false);
                const match = data.match(/id=([^&]+)/);
                setDeviceId(match ? match[1] : data);
              }}
            />
          </View>
        )}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            style={[styles.btnOutline, { borderColor: Brand.green, flex: 1 }]}
            onPress={async () => {
              if (!permission?.granted) await requestPermission();
              setScanning(!scanning);
            }}
          >
            <Text style={{ color: Brand.green, fontWeight: '700', fontSize: 13 }}>{t('onboarding.scan_qr')}</Text>
          </Pressable>
          <Pressable style={[styles.btn, { flex: 1 }]} onPress={handleClaim} disabled={busy}>
            <Text style={styles.btnTxt}>{t('onboarding.claim_device')}</Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.h2, { color: theme.text }]}>{t('onboarding.wifi_setup')}</Text>
        <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 10 }}>{t('onboarding.wifi_hint')}</Text>
        <TextInput style={inputStyle} placeholder="Wi-Fi SSID" placeholderTextColor={theme.textMuted} value={wifiSsid} onChangeText={setWifiSsid} />
        <TextInput style={inputStyle} placeholder="Wi-Fi Password" placeholderTextColor={theme.textMuted} secureTextEntry value={wifiPass} onChangeText={setWifiPass} />
        <Pressable style={styles.btn} onPress={handleSendLocalWifi} disabled={busy}>
          <Text style={styles.btnTxt}>{t('onboarding.send_to_device')}</Text>
        </Pressable>
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 16 },
  h2: { fontSize: 18, fontWeight: '800', marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15, marginBottom: 10 },
  btn: { backgroundColor: Brand.green, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnOutline: { borderWidth: 1.5, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnTxt: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
