import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '../src/api/client';
import { useAppStore } from '../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../src/theme/tokens';

export default function OnboardingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const darkMode = useAppStore((s) => s.darkMode);
  const theme = darkMode ? DarkTheme : LightTheme;

  const token = useAppStore((s) => s.token);
  const setAuth = useAppStore((s) => s.setAuth);
  const setDevices = useAppStore((s) => s.setDevices);
  const language = useAppStore((s) => s.language);
  const apiUrl = useAppStore((s) => s.apiUrl);
  const deviceKey = useAppStore((s) => s.deviceKey);

  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('Farmer');

  const [deviceId, setDeviceId] = useState('CC-');
  const [deviceName, setDeviceName] = useState('AgriGuard-01');
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();

  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAuth = async () => {
    setBusy(true);
    try {
      const res = isRegister
        ? await api.register(email.trim(), name.trim(), password, language)
        : await api.login(email.trim(), password);
      await setAuth(res.access_token, res.user_id, res.name);
      const list = await api.listDevices();
      setDevices(list);
      Alert.alert('OK', `${res.name} signed in`);
    } catch (e: any) {
      Alert.alert('Auth Error', e.message);
    }
    setBusy(false);
  };

  const handleClaim = async () => {
    setBusy(true);
    try {
      await api.claimDevice(deviceId.trim(), deviceName.trim());
      const list = await api.listDevices();
      setDevices(list);
      router.replace('/(tabs)');
    } catch (e: any) {
      Alert.alert('Pair Error', e.message);
    }
    setBusy(false);
  };

  const handleSendLocalWifi = async () => {
    setBusy(true);
    try {
      await api.localSendCmd('192.168.4.1', deviceKey, { cmd: 'set_wifi', ssid: wifiSsid.trim(), pass: wifiPass });
      await api.localSendCmd('192.168.4.1', deviceKey, { cmd: 'set_backend', url: apiUrl, interval: 2 });
      Alert.alert('Sent', 'Wi-Fi and Backend URL saved to ESP32.');
    } catch (e: any) {
      Alert.alert('AP Error', `${e.message}. Connect phone Wi-Fi to AgriGuard-XXXX first.`);
    }
    setBusy(false);
  };

  const inputStyle = [styles.input, { backgroundColor: theme.cardAlt, color: theme.text, borderColor: theme.border }];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16 }}>
      {!token && (
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.h2, { color: theme.text }]}>
            {isRegister ? t('onboarding.register') : t('onboarding.login')}
          </Text>
          {isRegister && (
            <TextInput style={inputStyle} placeholder={t('onboarding.name')} placeholderTextColor={theme.textMuted} value={name} onChangeText={setName} />
          )}
          <TextInput style={inputStyle} placeholder={t('onboarding.email')} placeholderTextColor={theme.textMuted} autoCapitalize="none" value={email} onChangeText={setEmail} />
          <TextInput style={inputStyle} placeholder={t('onboarding.password')} placeholderTextColor={theme.textMuted} secureTextEntry value={password} onChangeText={setPassword} />
          <Pressable style={styles.btn} onPress={handleAuth} disabled={busy}>
            <Text style={styles.btnTxt}>{isRegister ? t('onboarding.register') : t('onboarding.login')}</Text>
          </Pressable>
          <Pressable onPress={() => setIsRegister(!isRegister)} style={{ marginTop: 12, alignItems: 'center' }}>
            <Text style={{ color: Brand.green, fontWeight: '700' }}>
              {isRegister ? t('onboarding.login') : t('onboarding.register')}
            </Text>
          </Pressable>
        </View>
      )}

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.h2, { color: theme.text }]}>{t('onboarding.pair_title')}</Text>
        <TextInput style={inputStyle} placeholder={t('onboarding.device_id')} placeholderTextColor={theme.textMuted} value={deviceId} onChangeText={setDeviceId} />
        <TextInput style={inputStyle} placeholder="Device Name" placeholderTextColor={theme.textMuted} value={deviceName} onChangeText={setDeviceName} />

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
            <Text style={{ color: Brand.green, fontWeight: '700' }}>{t('onboarding.scan_qr')}</Text>
          </Pressable>
          <Pressable style={[styles.btn, { flex: 1 }]} onPress={handleClaim} disabled={busy || !token}>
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
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 16 },
  h2: { fontSize: 18, fontWeight: '800', marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15, marginBottom: 10 },
  btn: { backgroundColor: Brand.green, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnOutline: { borderWidth: 1.5, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnTxt: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
});
