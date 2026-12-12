import Slider from '@react-native-community/slider';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/api/client';
import { ShelfRing } from '../../src/components/ShelfRing';
import { StatusBadge } from '../../src/components/StatusBadge';
import { ThresholdChart } from '../../src/components/ThresholdChart';
import { useAppStore } from '../../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../../src/theme/tokens';
import { AlertItem, AnalyticsSummary, CropProfile, StorageRecommendation } from '../../src/types/protocol';

type TabKey = 'live' | 'analysis' | 'control' | 'alerts';

export default function DeviceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const deviceId = String(id);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const darkMode = useAppStore((s) => s.darkMode);
  const theme = darkMode ? DarkTheme : LightTheme;
  const language = useAppStore((s) => s.language);
  const localMode = useAppStore((s) => s.localMode);
  const localIp = useAppStore((s) => s.localIp);
  const deviceKey = useAppStore((s) => s.deviceKey);

  const tel = useAppStore((s) => s.telemetryByDevice[deviceId]);
  const dec = useAppStore((s) => s.decisionByDevice[deviceId]);
  const liveHist = useAppStore((s) => s.historyByDevice[deviceId] || []);
  const commands = useAppStore((s) => s.commands);
  const upsertCommand = useAppStore((s) => s.upsertCommand);

  const [tab, setTab] = useState<TabKey>('live');
  const [rangeH, setRangeH] = useState(6);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [series, setSeries] = useState<Array<any>>([]);
  const [profiles, setProfiles] = useState<CropProfile[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  // Session & Threshold Editor state
  const [selectedCrop, setSelectedCrop] = useState('VEG');
  const [targetDays, setTargetDays] = useState('3');
  const [safeRec, setSafeRec] = useState<StorageRecommendation | null>(null);

  const [editTMax, setEditTMax] = useState(28);
  const [editTMin, setEditTMin] = useState(1);
  const [editHMax, setEditHMax] = useState(90);
  const [editRWarn, setEditRWarn] = useState(0.85);
  const [editRCrit, setEditRCrit] = useState(0.65);
  const [newWifiSsid, setNewWifiSsid] = useState('');
  const [newWifiPass, setNewWifiPass] = useState('');
  const [newBackendUrl, setNewBackendUrl] = useState(useAppStore.getState().apiUrl);

  useEffect(() => {
    api.listProfiles().then(setProfiles).catch(() => {});
  }, []);

  useEffect(() => {
    if (tel?.profile) {
      setSelectedCrop(tel.profile.code);
      setEditTMax(tel.profile.temp_max);
      setEditTMin(tel.profile.temp_min);
      setEditHMax(tel.profile.hum_max);
      setEditRWarn(tel.profile.ratio_warn);
      setEditRCrit(tel.profile.ratio_crit);
    }
  }, [tel?.profile?.code]);

  useEffect(() => {
    if (tab === 'analysis') {
      api.getAnalytics(deviceId, rangeH).then(setAnalytics).catch(() => {});
      api.getTelemetry(deviceId, rangeH).then(setSeries).catch(() => {});
    } else if (tab === 'alerts') {
      api.listAlerts(deviceId).then(setAlerts).catch(() => {});
    }
  }, [tab, rangeH, deviceId]);

  const sendCmd = async (cmd: string, payload: Record<string, any> = {}) => {
    try {
      if (localMode) {
        await api.localSendCmd(localIp, deviceKey, { cmd, ...payload });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        return;
      }
      const res = await api.sendCommand(deviceId, cmd, payload);
      upsertCommand({ ...res, cmd });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e: any) {
      Alert.alert('Command Failed', e.message);
    }
  };

  const handleCheckSafeTemp = async () => {
    const days = Math.max(0.5, parseFloat(targetDays) || 3);
    try {
      const rec = await api.getTargetStorage(selectedCrop, days);
      setSafeRec(rec);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleStartIdealMode = async () => {
    const days = Math.max(0.5, parseFloat(targetDays) || 3);
    try {
      const res = await api.startStorageMode(deviceId, selectedCrop, days, true);
      setSafeRec(res.recommendation);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(
        'Ideal Mode Active',
        `Auto-calibrated for ${selectedCrop} (${days}d): Temp <= ${res.recommendation.recommended_temp_c}°C, Hum < ${res.recommendation.recommended_hum_max}%`
      );
    } catch (e: any) {
      Alert.alert('Ideal Mode Error', e.message);
    }
  };

  const handleApplyThresholds = async () => {
    if (editRCrit >= editRWarn || editTMin >= editTMax) {
      Alert.alert('Invalid Thresholds', 'Ensure ratio_crit < ratio_warn and temp_min < temp_max.');
      return;
    }
    const idx = profiles.find((p) => p.code === selectedCrop)?.idx ?? tel?.profile?.idx ?? 0;
    await sendCmd('set_profile_config', {
      idx,
      temp_max: Number(editTMax.toFixed(1)),
      temp_min: Number(editTMin.toFixed(1)),
      hum_max: Number(editHMax.toFixed(0)),
      ratio_warn: Number(editRWarn.toFixed(2)),
      ratio_crit: Number(editRCrit.toFixed(2)),
    });
  };

  const lvl = (dec?.level ?? tel?.alert?.level ?? 0) as 0 | 1 | 2;
  const recentCmds = Object.values(commands)
    .filter((c) => c.device_id === deviceId)
    .slice(-4)
    .reverse();

  const tempSeries = series.length > 1 ? series.map((r) => r.temp_c ?? 0) : liveHist.map((p) => p.temp ?? 0);
  const humSeries = series.length > 1 ? series.map((r) => r.hum_pct ?? 0) : liveHist.map((p) => p.hum ?? 0);
  const gasSeries = series.length > 1 ? series.map((r) => r.ratio ?? 1) : liveHist.map((p) => p.ratio);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      {/* Sub-tabs */}
      <View style={[styles.tabBar, { backgroundColor: theme.card, borderColor: theme.border }]}>
        {(['live', 'analysis', 'control', 'alerts'] as TabKey[]).map((k) => (
          <Pressable
            key={k}
            style={[styles.tabBtn, tab === k && { borderBottomColor: Brand.green, borderBottomWidth: 3 }]}
            onPress={() => setTab(k)}
          >
            <Text style={{ color: tab === k ? Brand.green : theme.textMuted, fontWeight: '800', fontSize: 13 }}>
              {t(`detail.${k}`)}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 14, paddingBottom: Math.max(insets.bottom, 28) + 48 }}
      >
        {tab === 'live' && (
          <>
            <View style={[styles.card, styles.heroRow, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <StatusBadge level={lvl} theme={theme} />
                  <Text style={{ color: theme.textMuted, fontWeight: '700', fontSize: 12 }}>
                    {tel?.profile?.code ?? 'VEG'}
                    {tel?.sensors?.target_days ? ` • ${tel.sensors.target_days}d` : ''}
                  </Text>
                </View>
                <Text style={[styles.heroMsg, { color: theme.text }]}>{dec?.msg || tel?.alert?.text || 'ALL GOOD'}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>
                  {language === 'bn' ? dec?.advice_bn : dec?.advice_en || tel?.alert?.sub || ''}
                </Text>
                <View style={styles.badgeRow}>
                  <Text style={[styles.smallTag, { backgroundColor: theme.cardAlt, color: theme.textMuted }]}>
                    {t('detail.model_badge', { model: dec?.model || 'gbdt_spoilage-2.0.0' })}
                  </Text>
                </View>
              </View>
              <ShelfRing
                consumedPct={tel?.shelf?.consumed_pct ?? 0}
                remainingTxt={tel?.shelf?.remaining_txt ?? '--'}
                level={lvl}
                size={108}
                textColor={theme.text}
                mutedColor={theme.textMuted}
              />
            </View>

            {/* Sensor Tiles */}
            <View style={styles.tilesRow}>
              <View style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>{t('home.temp')}</Text>
                <Text style={[styles.tileVal, { color: theme.text }]}>
                  {tel?.sensors?.temp_c !== null && tel?.sensors?.temp_c !== undefined ? `${tel.sensors.temp_c.toFixed(1)}°C` : '--'}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  {tel?.sensors?.temp_base ? `Base ${tel.sensors.temp_base}°C` : `${tel?.profile?.temp_min ?? 1}..${tel?.profile?.temp_max ?? 28}°C`}
                </Text>
              </View>
              <View style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>{t('home.hum')}</Text>
                <Text style={[styles.tileVal, { color: theme.text }]}>
                  {tel?.sensors?.hum_pct !== null && tel?.sensors?.hum_pct !== undefined ? `${tel.sensors.hum_pct.toFixed(0)}%` : '--'}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  {tel?.sensors?.dew_c !== null && tel?.sensors?.dew_c !== undefined ? `Dew ${tel.sensors.dew_c.toFixed(1)}°C` : `Max ${tel?.profile?.hum_max ?? 90}%`}
                  {tel?.sensors?.battery_pct !== null && tel?.sensors?.battery_pct !== undefined ? ` • Bat ${tel.sensors.battery_pct}%` : ''}
                </Text>
              </View>
              <View style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>{t('home.gas')}</Text>
                <Text style={[styles.tileVal, { color: theme.text }]}>{tel?.sensors?.ratio?.toFixed(2) ?? '--'}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  {tel?.sensors && tel.sensors.gas_confidence < 0.8 ? t('status.stabilizing') : `NH3 ~${tel?.sensors?.nh3_ppm?.toFixed(0) ?? 0}`}
                </Text>
              </View>
            </View>

            {/* Quick Mute / Risk */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
              <View>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>{t('detail.loss_risk')}</Text>
                <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900' }}>
                  {dec ? `${Math.round(dec.risk * 100)}%` : '--'}
                </Text>
              </View>
              <Pressable
                style={[styles.btn, { paddingHorizontal: 18 }]}
                onPress={() => sendCmd('mute', { value: !(tel?.alert?.muted ?? false) })}
              >
                <Text style={styles.btnTxt}>{tel?.alert?.muted ? t('detail.unmute') : t('detail.mute')}</Text>
              </Pressable>
            </View>
          </>
        )}

        {tab === 'analysis' && (
          <>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {[1, 6, 24, 168].map((h) => (
                <Pressable
                  key={h}
                  style={[styles.chip, { backgroundColor: rangeH === h ? Brand.green : theme.card, borderColor: theme.border }]}
                  onPress={() => setRangeH(h)}
                >
                  <Text style={{ color: rangeH === h ? '#FFFFFF' : theme.text, fontWeight: '700' }}>
                    {h === 168 ? '7d' : `${h}h`}
                  </Text>
                </Pressable>
              ))}
            </View>

            <ThresholdChart
              title={t('home.temp')}
              unit="°C"
              values={tempSeries}
              minBand={tel?.profile?.temp_min}
              maxBand={tel?.profile?.temp_max}
              color="#EF4444"
              theme={theme}
            />
            <ThresholdChart
              title={t('home.hum')}
              unit="%"
              values={humSeries}
              maxBand={tel?.profile?.hum_max}
              color="#3B82F6"
              theme={theme}
            />
            <ThresholdChart
              title={t('home.gas')}
              unit="Rs/R0"
              values={gasSeries}
              minBand={tel?.profile?.ratio_warn}
              maxBand={1.05}
              color={Brand.green}
              theme={theme}
            />

            {analytics && (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={[styles.h3, { color: theme.text }]}>{t('detail.analysis')}</Text>
                <Text style={{ color: theme.text }}>{t('detail.time_in_range')}: {analytics.time_in_range_pct}%</Text>
                <Text style={{ color: theme.text }}>{t('detail.above_temp_max')}: {analytics.minutes_above_temp_max} min</Text>
                <Text style={{ color: theme.text }}>{t('detail.loss_risk')}: {Math.round(analytics.loss_risk_score * 100)}%</Text>
              </View>
            )}

            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.h3, { color: theme.text }]}>{t('detail.why_decision')}</Text>
              {(dec?.reasons?.length ? dec.reasons : [{ code: 'OPTIMAL', weight: 0, detail: 'Within safe limits' }]).map((r, i) => (
                <Text key={i} style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>
                  • {r.code}: {r.detail}
                </Text>
              ))}
              <Pressable
                style={[styles.btnOutline, { borderColor: Brand.green, marginTop: 12 }]}
                onPress={() => Share.share({ message: `AgriGuard CSV: ${useAppStore.getState().apiUrl}/api/v1/devices/${deviceId}/export.csv` })}
              >
                <Text style={{ color: Brand.green, fontWeight: '700' }}>{t('detail.export_csv')}</Text>
              </Pressable>
            </View>
          </>
        )}

        {tab === 'control' && (
          <>
            {/* User-Selected Storage Session */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.h3, { color: theme.text }]}>{t('control.start_session')}</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 8 }}>{t('control.select_crop')}</Text>
              <View style={styles.cropGrid}>
                {(profiles.length ? profiles : [{ idx: 0, code: 'VEG' }, { idx: 1, code: 'FRUIT' }, { idx: 2, code: 'MILK' }, { idx: 3, code: 'GRAIN' }] as any[]).map((p, i) => (
                  <Pressable
                    key={p.code}
                    style={[
                      styles.cropPill,
                      {
                        backgroundColor: selectedCrop === p.code ? Brand.green : theme.cardAlt,
                        borderColor: theme.border,
                      },
                    ]}
                    onPress={() => {
                      setSelectedCrop(p.code);
                      sendCmd('set_profile', { idx: p.idx ?? i });
                    }}
                  >
                    <Text style={{ color: selectedCrop === p.code ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 12 }}>
                      {p.code}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 10 }}>{t('control.target_days')}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.cardAlt, color: theme.text, borderColor: theme.border }]}
                keyboardType="numeric"
                value={targetDays}
                onChangeText={setTargetDays}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable style={[styles.btnOutline, { borderColor: Brand.green, flex: 1 }]} onPress={handleCheckSafeTemp}>
                  <Text style={{ color: Brand.green, fontWeight: '700', fontSize: 12, textAlign: 'center' }} numberOfLines={2}>{t('control.check_safe_temp')}</Text>
                </Pressable>
                <Pressable style={[styles.btn, { flex: 1 }]} onPress={handleStartIdealMode}>
                  <Text style={[styles.btnTxt, { fontSize: 12 }]} numberOfLines={2}>{t('control.ideal_mode_btn')}</Text>
                </Pressable>
              </View>

              {safeRec && (
                <View style={{ marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: theme.freshBg }}>
                  <Text style={{ color: Brand.greenDark, fontWeight: '800', fontSize: 13 }}>
                    Ideal Limits ({safeRec.target_days}d): Temp ≤ {safeRec.recommended_temp_c}°C • Hum &lt; {safeRec.recommended_hum_max}% • Gas ≥ {safeRec.recommended_ratio_warn}
                  </Text>
                  <Text style={{ color: Brand.greenDark, fontSize: 12, marginTop: 4 }}>
                    {language === 'bn' ? safeRec.advice_bn : safeRec.advice_en}
                  </Text>
                </View>
              )}
            </View>

            {/* Threshold Editor */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.h3, { color: theme.text }]}>{t('control.thresholds')}</Text>
              <Text style={{ color: theme.text }}>Temp Max: {editTMax.toFixed(1)}°C</Text>
              <Slider minimumValue={0} maximumValue={45} step={0.5} value={editTMax} onValueChange={setEditTMax} minimumTrackTintColor={Brand.green} />
              <Text style={{ color: theme.text }}>Temp Min: {editTMin.toFixed(1)}°C</Text>
              <Slider minimumValue={-10} maximumValue={25} step={0.5} value={editTMin} onValueChange={setEditTMin} minimumTrackTintColor={Brand.green} />
              <Text style={{ color: theme.text }}>Humidity Max: {editHMax.toFixed(0)}%</Text>
              <Slider minimumValue={40} maximumValue={98} step={1} value={editHMax} onValueChange={setEditHMax} minimumTrackTintColor={Brand.green} />
              <Text style={{ color: theme.text }}>Gas Warn Ratio: {editRWarn.toFixed(2)}</Text>
              <Slider minimumValue={0.5} maximumValue={1.0} step={0.01} value={editRWarn} onValueChange={setEditRWarn} minimumTrackTintColor={Brand.watch} />
              <Text style={{ color: theme.text }}>Gas Crit Ratio: {editRCrit.toFixed(2)}</Text>
              <Slider minimumValue={0.3} maximumValue={0.95} step={0.01} value={editRCrit} onValueChange={setEditRCrit} minimumTrackTintColor={Brand.critical} />

              <Pressable style={styles.btn} onPress={handleApplyThresholds}>
                <Text style={styles.btnTxt}>{t('control.apply_thresholds')}</Text>
              </Pressable>
            </View>

            {/* Device Actions */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 8 }}>
                {t('control.last_changed', { src: tel?.control?.last_src || 'MANUAL' })}
              </Text>
              <View style={styles.switchRow}>
                <Text style={{ color: theme.text, fontWeight: '700' }}>{t('control.lock_buttons')}</Text>
                <Switch value={Boolean(tel?.control?.locked)} onValueChange={(v) => sendCmd('lock', { value: v })} />
              </View>
              <View style={styles.switchRow}>
                <Text style={{ color: theme.text, fontWeight: '700' }}>{t('control.buzzer')}</Text>
                <Switch value={Boolean(tel?.control?.buzzer_en ?? true)} onValueChange={(v) => sendCmd('set_settings', { buzzer: v })} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <Pressable
                  style={[styles.btn, { flex: 1 }]}
                  onPress={() => {
                    if (tel?.monitoring?.state === 'warmup') {
                      Alert.alert(
                        'MQ135 Warming Up',
                        `Sensor still warming (${tel.monitoring.gas_warmup_left_s ?? 0}s left). Wait for auto-calibration or calibrate now?`,
                        [
                          { text: 'Wait (Auto)', onPress: () => sendCmd('calibrate') },
                          { text: 'Calibrate Now', onPress: () => sendCmd('calibrate', { force: true }) },
                        ]
                      );
                    } else {
                      sendCmd('calibrate');
                    }
                  }}
                >
                  <Text style={styles.btnTxt}>{t('control.calibrate_now')}</Text>
                </Pressable>
                <Pressable style={[styles.btnOutline, { borderColor: Brand.watch, flex: 1 }]} onPress={() => sendCmd('test_alarm')}>
                  <Text style={{ color: Brand.watch, fontWeight: '800' }}>{t('control.test_alarm')}</Text>
                </Pressable>
              </View>

              {recentCmds.length > 0 && (
                <View style={{ marginTop: 12 }}>
                  {recentCmds.map((c) => (
                    <Text key={c.cmd_id} style={{ color: theme.textMuted, fontSize: 12 }}>
                      • {c.cmd || c.cmd_id.slice(0, 8)} → {t(`control.cmd_state.${c.state}`)}
                    </Text>
                  ))}
                </View>
              )}
            </View>

            {/* Change Device Wi-Fi */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.h3, { color: theme.text }]}>{t('control.wifi_setup_title')}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.cardAlt, color: theme.text, borderColor: theme.border }]}
                placeholder="Wi-Fi SSID"
                placeholderTextColor={theme.textMuted}
                value={newWifiSsid}
                onChangeText={setNewWifiSsid}
              />
              <TextInput
                style={[styles.input, { backgroundColor: theme.cardAlt, color: theme.text, borderColor: theme.border }]}
                placeholder="Wi-Fi Password"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                value={newWifiPass}
                onChangeText={setNewWifiPass}
              />
              <Pressable
                style={styles.btn}
                onPress={async () => {
                  if (!newWifiSsid.trim()) {
                    Alert.alert('Wi-Fi SSID প্রয়োজন', 'অনুগ্রহ করে Wi-Fi-এর নাম লিখুন।');
                    return;
                  }
                  try {
                    const via = await api.sendWifiToDevice(
                      deviceId,
                      newWifiSsid.trim(),
                      newWifiPass,
                      newBackendUrl.trim() || useAppStore.getState().apiUrl,
                      localIp,
                      deviceKey
                    );
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                    Alert.alert(
                      'Wi-Fi আপডেট হয়েছে ✓',
                      via === 'local'
                        ? `সরাসরি ESP32-এ "${newWifiSsid.trim()}" সেভ হয়েছে।`
                        : `Cloud-এ "${newWifiSsid.trim()}" কমান্ড পাঠানো হয়েছে।`
                    );
                  } catch (e: any) {
                    Alert.alert('Wi-Fi Update Failed', e.message);
                  }
                }}
              >
                <Text style={styles.btnTxt}>{t('control.update_wifi_btn')}</Text>
              </Pressable>

              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 12 }}>{t('control.backend_url_lbl')}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.cardAlt, color: theme.text, borderColor: theme.border }]}
                placeholder="https://agriguard-api.onrender.com"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                value={newBackendUrl}
                onChangeText={setNewBackendUrl}
              />
              <Pressable
                style={[styles.btnOutline, { borderColor: Brand.green }]}
                onPress={() => {
                  if (!newBackendUrl.trim()) return;
                  sendCmd('set_backend', { url: newBackendUrl.trim(), interval: 2 });
                }}
              >
                <Text style={{ color: Brand.green, fontWeight: '800', fontSize: 13 }}>{t('control.update_backend_btn')}</Text>
              </Pressable>
            </View>
          </>
        )}

        {tab === 'alerts' && (
          <>
            {alerts.length === 0 ? (
              <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 24 }}>{t('alerts.empty')}</Text>
            ) : (
              alerts.map((a) => (
                <View key={a.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 16, flex: 1 }}>{a.msg}</Text>
                    <StatusBadge level={(a.level as 0 | 1 | 2) || 1} theme={theme} />
                  </View>
                  <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>
                    {language === 'bn' ? a.advice_bn : a.advice_en}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    {!a.acked_at && (
                      <Pressable
                        style={[styles.btnOutline, { borderColor: Brand.green }]}
                        onPress={async () => {
                          await api.ackAlert(a.id).catch(() => {});
                          await sendCmd('ack_alert', {});
                          api.listAlerts(deviceId).then(setAlerts).catch(() => {});
                        }}
                      >
                        <Text style={{ color: Brand.green, fontWeight: '700' }}>{t('detail.ack')}</Text>
                      </Pressable>
                    )}
                    {!a.resolved_at && (
                      <Pressable
                        style={[styles.btnOutline, { borderColor: theme.textMuted }]}
                        onPress={async () => {
                          await api.resolveAlert(a.id).catch(() => {});
                          await sendCmd('ack_alert', {});
                          api.listAlerts(deviceId).then(setAlerts).catch(() => {});
                        }}
                      >
                        <Text style={{ color: theme.textMuted, fontWeight: '700' }}>{t('detail.resolve')}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', borderBottomWidth: 1 },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroMsg: { fontSize: 20, fontWeight: '900', marginTop: 6 },
  badgeRow: { flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  smallTag: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  tilesRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tile: { flex: 1, borderRadius: 14, borderWidth: 1, padding: 12 },
  tileVal: { fontSize: 18, fontWeight: '900', marginVertical: 4 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  h3: { fontSize: 16, fontWeight: '800', marginBottom: 8 },
  cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cropPill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15, marginVertical: 8 },
  btn: { backgroundColor: Brand.green, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnOutline: { borderWidth: 1.5, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { color: '#FFFFFF', fontWeight: '800', fontSize: 13, textAlign: 'center' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
});
