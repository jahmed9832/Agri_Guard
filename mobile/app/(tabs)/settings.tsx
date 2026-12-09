import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/api/client';
import { useAppStore } from '../../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../../src/theme/tokens';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const darkMode = useAppStore((s) => s.darkMode);
  const setDarkMode = useAppStore((s) => s.setDarkMode);
  const theme = darkMode ? DarkTheme : LightTheme;

  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const apiUrl = useAppStore((s) => s.apiUrl);
  const setApiUrl = useAppStore((s) => s.setApiUrl);
  const localMode = useAppStore((s) => s.localMode);
  const localIp = useAppStore((s) => s.localIp);
  const setLocalMode = useAppStore((s) => s.setLocalMode);
  const setAuth = useAppStore((s) => s.setAuth);
  const token = useAppStore((s) => s.token);

  const [urlInput, setUrlInput] = useState(apiUrl);
  const [ipInput, setIpInput] = useState(localIp);
  const [modelMeta, setModelMeta] = useState<{ model: string; model_kind: string; synthetic: boolean } | null>(null);
  const [bench, setBench] = useState<any>(null);

  useEffect(() => {
    api.modelInfo().then(setModelMeta).catch(() => {});
    api.modelBenchmark().then((r) => r.available && setBench(r.benchmark)).catch(() => {});
  }, [apiUrl]);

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
        contentContainerStyle={{ padding: 14, paddingBottom: Math.max(insets.bottom, 24) + 32 }}
      >
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.row}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>{t('settings.language')}</Text>
          <Pressable
            style={[styles.pill, { backgroundColor: Brand.green }]}
            onPress={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{language === 'bn' ? 'বাংলা' : 'English'}</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>{t('settings.theme')}</Text>
          <Switch value={darkMode} onValueChange={setDarkMode} />
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={{ color: theme.text, fontWeight: '700', marginBottom: 6 }}>{t('settings.backend_url')}</Text>
        <TextInput style={inputStyle} value={urlInput} onChangeText={setUrlInput} autoCapitalize="none" />
        <Pressable
          style={styles.btn}
          onPress={() => {
            setApiUrl(urlInput);
            Alert.alert('Saved', urlInput);
          }}
        >
          <Text style={styles.btnTxt}>{t('settings.save')}</Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.row}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>{t('settings.local_mode')}</Text>
          <Switch value={localMode} onValueChange={(v) => setLocalMode(v, ipInput)} />
        </View>
        <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 6 }}>{t('settings.local_ip')}</Text>
        <TextInput style={inputStyle} value={ipInput} onChangeText={(v) => { setIpInput(v); setLocalMode(localMode, v); }} />
      </View>

      {modelMeta && (
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15 }}>{t('settings.about_model')}</Text>
          <Text style={{ color: theme.textMuted, marginTop: 4 }}>Model: {modelMeta.model} ({modelMeta.model_kind})</Text>
          <Text style={{ color: modelMeta.synthetic ? Brand.watch : Brand.fresh, fontWeight: '700', marginTop: 2 }}>
            Synthetic: {modelMeta.synthetic ? 'YES (pipeline baseline)' : 'NO (real data)'}
          </Text>
          {bench && (
            <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border }}>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>Research Benchmark (Baseline vs Proposed):</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }}>
                • Baseline (Temp-Only): Acc {(bench.baseline_arrhenius_temp_only.accuracy * 100).toFixed(1)}% • RMSE {bench.baseline_arrhenius_temp_only.rmse_h}h
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                • Random Forest: Acc {(bench.random_forest_fusion.accuracy * 100).toFixed(1)}% • RMSE {bench.random_forest_fusion.rmse_h}h
              </Text>
              <Text style={{ color: Brand.fresh, fontWeight: '700', fontSize: 12, marginTop: 2 }}>
                • Proposed GBDT: Acc {(bench.proposed_gbdt_fusion.accuracy * 100).toFixed(1)}% • RMSE {bench.proposed_gbdt_fusion.rmse_h}h • R² {bench.proposed_gbdt_fusion.r2}
              </Text>
            </View>
          )}
          <Pressable
            style={[styles.btn, { marginTop: 12 }]}
            onPress={() => Share.share({ message: `${apiUrl}/api/v1/research/dataset.csv` })}
          >
            <Text style={styles.btnTxt}>Export Research Dataset (CSV)</Text>
          </Pressable>
        </View>
      )}

      {token && (
        <Pressable
          style={[styles.btn, { backgroundColor: Brand.critical }]}
          onPress={() => setAuth(null)}
        >
          <Text style={styles.btnTxt}>{t('settings.logout')}</Text>
        </Pressable>
      )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  pill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14, marginVertical: 8 },
  btn: { backgroundColor: Brand.green, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  btnTxt: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
