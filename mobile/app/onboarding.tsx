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

  const handleClaim = async () => {
    if (!deviceId.trim()) return;
    setBusy(true);
    try {
      await ensureSession();
      await api.claimDevice(deviceId.trim(), deviceName.trim() || undefined);
      const list = await api.listDevices();
      setDevices(list);
      router.replace('/(tabs)');
    } catch (e: any) {
      Alert.alert('Connect Error', e.message);
    }
    setBusy(false);
  };

  const handleSendLocalWifi = async () => {
    if (!wifiSsid.trim()) {
      Alert.alert('Wi-Fi SSID প্রয়োজন', 'অনুগ্রহ করে আপনার Wi-Fi-এর নাম (SSID) লিখুন।');
      return;
    }
    setBusy(true);
    try {
      await ensureSession().catch(() => {});
      const via = await api.sendWifiToDevice(
        deviceId.trim() || DEFAULT_DEVICE_ID,
        wifiSsid.trim(),
        wifiPass,
        apiUrl,
        '192.168.4.1',
        deviceKey
      );
      if (via === 'local') {
        Alert.alert(
          'Wi-Fi সেভ হয়েছে ✓',
          `ESP32 সরাসরি "${wifiSsid.trim()}"-এ কানেক্ট হচ্ছে এবং Render ব্যাকএন্ডে রিয়েল-টাইম ডেটা পাঠাবে। এখন আপনার ফোন সাধারণ Wi-Fi বা মোবাইল ডেটায় ফিরিয়ে আনতে পারেন।`
        );
      } else {
        Alert.alert(
          'Cloud-এ পাঠানো হয়েছে ✓',
          `ESP32 (${deviceId.trim() || DEFAULT_DEVICE_ID}) অনলাইন থাকলে সাথে সাথে "${wifiSsid.trim()}"-এ সুইচ করবে। ডিভাইসটি অফলাইন থাকলে ফোনের Wi-Fi আগে "AgriGuard-XXXX" (pass: agriguard123) হটস্পটে কানেক্ট করে আবার চাপুন।`
        );
      }
    } catch (e: any) {
      Alert.alert(
        'Connect ব্যর্থ',
        `${e.message}\n\nটিপস: ESP32-এ প্রথমবার Wi-Fi সেট করতে ফোনের Wi-Fi আগে "AgriGuard-XXXX" (পাসওয়ার্ড: agriguard123) হটস্পটে কানেক্ট করে এখানে Connect চাপুন।`
      );
    }
    setBusy(false);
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
