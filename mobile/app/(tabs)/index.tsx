import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Activity, Droplets, Flame, Plus, Settings2, Sliders, Thermometer, Trash2, VolumeX, Wifi, WifiOff } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/api/client';
import { AgriLogo } from '../../src/components/AgriLogo';
import { ShelfRing } from '../../src/components/ShelfRing';
import { StatusBadge } from '../../src/components/StatusBadge';
import { ThresholdChart } from '../../src/components/ThresholdChart';
import { DEFAULT_DEVICE_ID, useAppStore } from '../../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../../src/theme/tokens';

export default function HomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const darkMode = useAppStore((s) => s.darkMode);
  const theme = darkMode ? DarkTheme : LightTheme;

  const token = useAppStore((s) => s.token);
  const language = useAppStore((s) => s.language);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const localMode = useAppStore((s) => s.localMode);
  const setLocalMode = useAppStore((s) => s.setLocalMode);
  const localIp = useAppStore((s) => s.localIp);
  const deviceKey = useAppStore((s) => s.deviceKey);
  const devices = useAppStore((s) => s.devices);
  const setDevices = useAppStore((s) => s.setDevices);
  const removeDevice = useAppStore((s) => s.removeDevice);
  const setAuth = useAppStore((s) => s.setAuth);
  const telemetryByDevice = useAppStore((s) => s.telemetryByDevice);
  const decisionByDevice = useAppStore((s) => s.decisionByDevice);
  const lastSeenByDevice = useAppStore((s) => s.lastSeenByDevice);
  const historyByDevice = useAppStore((s) => s.historyByDevice);

  const [refreshing, setRefreshing] = useState(false);
  const [cmdBanner, setCmdBanner] = useState<string | null>(null);
  const [nowStr, setNowStr] = useState(() => new Date().toLocaleString());
  const cmdBusyRef = React.useRef(false);
  const bannerTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const ingestTelemetry = useAppStore((s) => s.ingestTelemetry);
  const ingestDecision = useAppStore((s) => s.ingestDecision);

  useEffect(() => {
    const tmr = setInterval(() => setNowStr(new Date().toLocaleString()), 10000);
    return () => {
      clearInterval(tmr);
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    };
  }, []);

  const loadDevices = async () => {
    setRefreshing(true);
    try {
      if (!useAppStore.getState().token) {
        const guest = await api.guestSession();
        await setAuth(guest.access_token, guest.user_id, guest.name);
      }
      let list = await api.listDevices();
      if (!list.some((d) => d.id === DEFAULT_DEVICE_ID)) {
        await api.claimDevice(DEFAULT_DEVICE_ID, 'AgriGuard').catch(() => {});
        list = await api.listDevices();
      }
      setDevices(list);
      await Promise.all(
        list.map(async (d) => {
          const lat = await api.getLatest(d.id).catch(() => null);
        if (lat?.telemetry) {
          ingestTelemetry(d.id, {
            id: d.id,
            name: d.name,
            fw: d.fw,
            seq: 0,
            cfg_version: d.cfg_version,
            profile: {
              idx: d.active_profile_idx,
              code: lat.telemetry.profile_code || 'VEG',
              name: lat.telemetry.profile_code || 'VEG',
              ratio_warn: 0.85,
              ratio_crit: 0.65,
              temp_max: 28,
              temp_min: 1,
              hum_max: 90,
              shelf_ref_h: 48,
              q10: 2.5,
            },
            sensors: {
              temp_c: lat.telemetry.temp_c,
              hum_pct: lat.telemetry.hum_pct,
              dew_c: null,
              ratio: lat.telemetry.ratio ?? 1.0,
              drop_per_min: 0,
              nh3_ppm: lat.telemetry.nh3_ppm ?? 0,
              warmup_s: 0,
              gas_confidence: lat.telemetry.gas_conf ?? 1.0,
            },
            shelf: {
              consumed_pct: lat.telemetry.shelf_consumed ?? 0,
              remaining_h: lat.telemetry.remaining_h ?? 48,
              remaining_txt: `${Math.round(lat.telemetry.remaining_h ?? 48)}h`,
              speed_x: 1,
              batch_s: 0,
            },
            alert: { level: lat.decision?.level ?? 0, text: lat.decision?.msg ?? 'ALL GOOD', sub: lat.decision?.msg2 ?? '', muted: false, reasons: [] },
            control: { last_src: 'CLOUD', locked: false, screen_on: true, page: 0, calibrating: false, buzzer_en: true },
          });
        }
        if (lat?.decision) {
          ingestDecision({
            type: 'decision',
            device_id: d.id,
            ts: Math.floor(Date.now() / 1000),
            seq_ref: 0,
            level: lat.decision.level,
            risk: lat.decision.risk,
            remaining_h: lat.decision.remaining_h,
            confidence: 0.9,
            msg: lat.decision.msg,
            msg2: lat.decision.msg2,
            advice_en: '',
            advice_bn: '',
            reasons: [],
            model: lat.decision.model,
            model_kind: 'gbdt+q10',
            synthetic: lat.decision.synthetic,
          }, false);
        }
        })
      );
    } catch {}
    setRefreshing(false);
  };

  useEffect(() => {
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const run = async () => {
      await loadDevices();
      if (!useAppStore.getState().wsConnected && retries < 5) {
        retries++;
        retryTimer = setTimeout(run, 3500);
      }
    };
    run();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        retries = 0;
        api.healthz().catch(() => {});
        loadDevices();
      }
    });
    const poll = setInterval(() => {
      if (!useAppStore.getState().wsConnected && !useAppStore.getState().localMode) {
        loadDevices();
      }
    }, 10000);
    return () => {
      sub.remove();
      clearInterval(poll);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [token]);

  // Auto-detect ESP32 hotspot (192.168.4.1) when Cloud WS is offline, and auto-return to Cloud when internet is back
  useEffect(() => {
    let active = true;
    let localMisses = 0;
    const probeLocal = async () => {
      if (!active) return;
      if (wsConnected && !localMode) return;
      try {
        const st = await api.localGetStatus(localIp || '192.168.4.1');
        localMisses = 0;
        if (!active || !st?.id) return;
        const existing = useAppStore.getState().devices;
        if (!existing.some((d) => d.id === st.id)) {
          setDevices([
            {
              id: st.id,
              name: st.name || 'AgriGuard',
              fw: st.fw || '4.3.3',
              online: true,
              last_seen: new Date().toISOString(),
              cfg_version: st.cfg_version ?? 1,
              active_profile_idx: st.profile?.idx ?? 0,
            },
            ...existing,
          ]);
        }
        ingestTelemetry(st.id, st);
        if (st.alert) {
          ingestDecision({
            type: 'decision',
            device_id: st.id,
            ts: st.ts || Math.floor(Date.now() / 1000),
            seq_ref: st.seq || 0,
            level: st.alert.level ?? 0,
            risk: st.alert.level >= 2 ? 0.85 : st.alert.level === 1 ? 0.45 : 0.05,
            remaining_h: st.shelf?.remaining_h ?? 48,
            confidence: st.sensors?.gas_confidence ?? 0.9,
            msg: st.alert.text || 'ALL GOOD',
            msg2: st.alert.sub || '',
            advice_en: st.alert.sub || '',
            advice_bn: st.alert.sub || '',
            reasons: [],
            model: 'edge-local',
            model_kind: 'edge',
            synthetic: false,
          });
        }
        if (!localMode) setLocalMode(true, localIp || '192.168.4.1');
      } catch {
        if (localMode && ++localMisses >= 2) {
          api.healthz().then(() => { if (active) setLocalMode(false); }).catch(() => {});
        }
      }
    };
    probeLocal();
    const id = setInterval(probeLocal, localMode ? 2500 : 6000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [wsConnected, localMode, localIp]);

  const sortedDevices = [...devices].sort((a, b) => {
    const oa = (a.online || (lastSeenByDevice[a.id] && Date.now() - lastSeenByDevice[a.id] < 20000)) ? 1 : 0;
    const ob = (b.online || (lastSeenByDevice[b.id] && Date.now() - lastSeenByDevice[b.id] < 20000)) ? 1 : 0;
    if (ob !== oa) return ob - oa;
    if (a.id === DEFAULT_DEVICE_ID && b.id !== DEFAULT_DEVICE_ID) return -1;
    if (b.id === DEFAULT_DEVICE_ID && a.id !== DEFAULT_DEVICE_ID) return 1;
    const la = decisionByDevice[a.id]?.level ?? telemetryByDevice[a.id]?.alert?.level ?? 0;
    const lb = decisionByDevice[b.id]?.level ?? telemetryByDevice[b.id]?.alert?.level ?? 0;
    return lb - la;
  });

  const confirmDeleteDevice = (id: string, name: string) => {
    Alert.alert(
      'Remove Device',
      `Delete "${name}" (${id}) from dashboard?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await api.deleteDevice(id).catch(() => {});
            removeDevice(id);
          },
        },
      ]
    );
  };

  let nFresh = 0;
  let nWatch = 0;
  let nAlert = 0;
  sortedDevices.forEach((d) => {
    const lvl = decisionByDevice[d.id]?.level ?? telemetryByDevice[d.id]?.alert?.level ?? 0;
    if (lvl === 2) nAlert++;
    else if (lvl === 1) nWatch++;
    else nFresh++;
  });

  const primary = sortedDevices[0];
  const pTel = primary ? telemetryByDevice[primary.id] : undefined;
  const pDec = primary ? decisionByDevice[primary.id] : undefined;
  const pHist = primary ? historyByDevice[primary.id] || [] : [];
  const pLvl = ((pDec?.level ?? pTel?.alert?.level ?? 0) as 0 | 1 | 2);
  const pLastMs = primary ? lastSeenByDevice[primary.id] : undefined;
  const pSecAgo = pLastMs ? Math.max(0, Math.round((Date.now() - pLastMs) / 1000)) : null;
  const hwOnline = Boolean(primary?.online || (pSecAgo !== null && pSecAgo < 20));

  const quickCmd = async (cmd: string, payload: Record<string, any> = {}, label?: string) => {
    if (!primary || cmdBusyRef.current) return;
    cmdBusyRef.current = true;
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    setCmdBanner(`Sending ${label || cmd}...`);
    try {
      if (localMode) {
        await api.localSendCmd(localIp, deviceKey, { cmd, ...payload });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (cmd === 'calibrate' && pTel?.monitoring?.state === 'warmup') {
          setCmdBanner(`⏳ MQ135 warming (${pTel.monitoring.gas_warmup_left_s ?? 0}s) — auto-calibrates after`);
        } else {
          setCmdBanner(`✓ ${label || cmd} executed locally on ${primary.name}`);
        }
      } else {
        const res = await api.sendCommand(primary.id, cmd, payload);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (!hwOnline) {
          setCmdBanner(`⚠ ESP32 Offline! Connect phone to AgriGuard AP & tap Connect / Wi-Fi`);
        } else if (cmd === 'calibrate' && pTel?.monitoring?.state === 'warmup') {
          setCmdBanner(`⏳ MQ135 warming (${pTel.monitoring.gas_warmup_left_s ?? 0}s) — auto-calibrates after`);
        } else if (res.state === 'sent') {
          setCmdBanner(`✓ ${label || cmd} sent to ${primary.name}`);
        } else {
          setCmdBanner(`⏳ ${label || cmd} queued (waiting for ESP32 Wi-Fi)`);
        }
      }
      bannerTimerRef.current = setTimeout(() => setCmdBanner(null), 3500);
    } catch (e: any) {
      setCmdBanner(null);
      Alert.alert('Command Error', e?.message || 'Command failed');
    } finally {
      cmdBusyRef.current = false;
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Brand + Connection + Summary Strip */}
      <View style={[styles.topStrip, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.brandRow}>
          <AgriLogo size={28} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.brandName, { color: theme.text }]} numberOfLines={1}>
              {t('app_name')}
            </Text>
            <View style={styles.connRow}>
              {wsConnected ? <Wifi size={12} color={Brand.fresh} /> : <WifiOff size={12} color={Brand.watch} />}
              <Text style={{ color: theme.textMuted, fontWeight: '700', fontSize: 10, flexShrink: 1 }} numberOfLines={1} ellipsizeMode="tail">
                {localMode ? t('status.local_mode') : wsConnected ? `Cloud: ${t('status.online')}` : `Cloud: ${t('status.offline')}`} • ESP32: {hwOnline ? t('status.online') : t('status.offline')}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.summaryPills}>
          <Text style={[styles.pill, { backgroundColor: theme.freshBg, color: Brand.fresh }]}>
            {t('home.summary_fresh', { n: nFresh })}
          </Text>
          <Text style={[styles.pill, { backgroundColor: theme.watchBg, color: Brand.watch }]}>
            {t('home.summary_watch', { n: nWatch })}
          </Text>
          <Text style={[styles.pill, { backgroundColor: theme.alertBg, color: Brand.critical }]}>
            {t('home.summary_alert', { n: nAlert })}
          </Text>
        </View>
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadDevices} />}
        contentContainerStyle={{ padding: 14, paddingBottom: Math.max(insets.bottom, 24) + 48 }}
      >
        {!primary ? (
          <View style={styles.empty}>
            <AgriLogo size={64} />
            <Text style={[styles.emptyTxt, { color: theme.textMuted, marginTop: 16 }]}>{t('home.no_devices')}</Text>
            <Pressable style={styles.cta} onPress={() => router.push('/onboarding')}>
              <Text style={styles.ctaTxt}>{t('home.add_device')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* Primary Device Hero Card */}
            <Pressable
              style={[styles.heroCard, { backgroundColor: theme.card, borderColor: theme.border }]}
              onPress={() => router.push(`/device/${primary.id}`)}
            >
              <View style={{ flex: 1, paddingRight: 10 }}>
                <View style={styles.cardHeader}>
                  <Text style={[styles.devName, { color: theme.text }]} numberOfLines={1}>
                    {primary.name}
                  </Text>
                  <StatusBadge level={pLvl} theme={theme} />
                  {sortedDevices.length > 1 && (
                    <Pressable onPress={() => confirmDeleteDevice(primary.id, primary.name)} hitSlop={8}>
                      <Trash2 size={15} color={theme.textMuted} />
                    </Pressable>
                  )}
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                  {pTel?.profile?.code ?? 'VEG'} • {primary.id}
                  {pSecAgo !== null ? ` • ${t('status.last_seen', { sec: pSecAgo })}` : ''}
                </Text>
                <Text style={[styles.heroHeadline, { color: pLvl === 2 ? Brand.critical : Brand.green }]} numberOfLines={1}>
                  {pTel?.monitoring?.state === 'warmup' && pTel?.monitoring?.gas_warmup_left_s
                    ? `MQ135 Warming (${pTel.monitoring.gas_warmup_left_s}s)`
                    : (pDec?.msg2 || pTel?.alert?.sub || t('home.connecting'))}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }} numberOfLines={2}>
                  {language === 'bn' ? pDec?.advice_bn : pDec?.advice_en || ''}
                </Text>
              </View>
              <ShelfRing
                consumedPct={pTel?.shelf?.consumed_pct ?? 0}
                remainingTxt={pTel?.shelf?.remaining_txt ?? '--'}
                level={pLvl}
                size={96}
                textColor={theme.text}
                mutedColor={theme.textMuted}
              />
            </Pressable>

            {/* Live 3-Tile Sensor Grid */}
            <View style={styles.tilesRow}>
              <View style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.tileHead}>
                  <Thermometer size={15} color="#EF4444" />
                  <Text style={[styles.tileLbl, { color: theme.textMuted }]}>{t('home.temp')}</Text>
                </View>
                <Text style={[styles.tileVal, { color: theme.text }]}>
                  {pTel?.sensors?.temp_c !== null && pTel?.sensors?.temp_c !== undefined ? `${pTel.sensors.temp_c.toFixed(1)}°C` : '--'}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 10 }} numberOfLines={1}>
                  {pTel?.sensors?.temp_base ? `${t('home.base_lbl')} ${pTel.sensors.temp_base}°C` : `${t('home.max_lbl')} ${pTel?.profile?.temp_max ?? 28}°C`}
                </Text>
              </View>

              <View style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.tileHead}>
                  <Droplets size={15} color="#3B82F6" />
                  <Text style={[styles.tileLbl, { color: theme.textMuted }]}>{t('home.hum')}</Text>
                </View>
                <Text style={[styles.tileVal, { color: theme.text }]}>
                  {pTel?.sensors?.hum_pct !== null && pTel?.sensors?.hum_pct !== undefined ? `${pTel.sensors.hum_pct.toFixed(0)}%` : '--'}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 10 }} numberOfLines={1}>
                  {pTel?.sensors?.dew_c !== null && pTel?.sensors?.dew_c !== undefined ? `${t('home.dew_lbl')} ${pTel.sensors.dew_c.toFixed(1)}°C` : `${t('home.max_lbl')} ${pTel?.profile?.hum_max ?? 90}%`}
                </Text>
              </View>

              <View style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.tileHead}>
                  <Flame size={15} color={Brand.green} />
                  <Text style={[styles.tileLbl, { color: theme.textMuted }]}>{t('home.gas')}</Text>
                </View>
                <Text style={[styles.tileVal, { color: theme.text }]}>
                  {pTel?.sensors?.ratio?.toFixed(2) ?? '--'}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 10 }} numberOfLines={1}>
                  {t('home.risk')}: {pDec ? `${Math.round(pDec.risk * 100)}%` : '--'}
                </Text>
              </View>
            </View>

            {/* Live Trend Chart right on Home */}
            <ThresholdChart
              title={`${t('home.temp')} (${t('home.live_suffix')})`}
              unit="°C"
              values={pHist.map((h) => h.temp ?? 0)}
              minBand={pTel?.profile?.temp_min}
              maxBand={pTel?.profile?.temp_max}
              color="#EF4444"
              theme={theme}
            />

            {/* Crop Quick Selector */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>{t('control.select_crop')}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[
                  { idx: 0, code: 'VEG', label: '🥬 VEG' },
                  { idx: 1, code: 'FRUIT', label: '🥭 FRUIT' },
                  { idx: 2, code: 'MILK', label: '🥛 MILK' },
                  { idx: 3, code: 'GRAIN', label: '🌾 GRAIN' },
                ].map((c) => {
                  const active = (pTel?.profile?.code ?? 'VEG') === c.code;
                  return (
                    <Pressable
                      key={c.code}
                      style={[
                        styles.cropBtn,
                        {
                          backgroundColor: active ? Brand.green : theme.cardAlt,
                          borderColor: active ? Brand.green : theme.border,
                        },
                      ]}
                      onPress={() => quickCmd('set_profile', { idx: c.idx }, `Crop: ${c.code}`)}
                    >
                      <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 11 }} numberOfLines={1}>
                        {c.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Quick Actions Grid */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>{t('home.quick_actions')}</Text>
              {cmdBanner && (
                <Text style={{ color: Brand.green, fontWeight: '800', fontSize: 12, marginBottom: 8 }}>
                  {cmdBanner}
                </Text>
              )}
              <View style={styles.actionsGrid}>
                <Pressable style={[styles.actionBtn, { backgroundColor: Brand.green }]} onPress={() => router.push(`/device/${primary.id}`)}>
                  <Activity size={16} color="#FFFFFF" />
                  <Text style={styles.actionTxtWhite} numberOfLines={2}>{t('home.full_monitor')}</Text>
                </Pressable>
                <Pressable
                  style={[styles.actionBtn, { backgroundColor: theme.cardAlt, borderColor: theme.border, borderWidth: 1 }]}
                  onPress={() => quickCmd('calibrate', {}, t('home.calibrate_room'))}
                >
                  <Sliders size={16} color={theme.text} />
                  <Text style={[styles.actionTxt, { color: theme.text }]} numberOfLines={2}>{t('home.calibrate_room')}</Text>
                </Pressable>
                <Pressable style={[styles.actionBtn, { backgroundColor: theme.cardAlt, borderColor: theme.border, borderWidth: 1 }]} onPress={() => quickCmd('mute', { value: !(pTel?.alert?.muted ?? false) }, pTel?.alert?.muted ? t('detail.unmute') : t('detail.mute'))}>
                  <VolumeX size={16} color={theme.text} />
                  <Text style={[styles.actionTxt, { color: theme.text }]} numberOfLines={2}>{pTel?.alert?.muted ? t('detail.unmute') : t('detail.mute')}</Text>
                </Pressable>
                <Pressable style={[styles.actionBtn, { backgroundColor: theme.cardAlt, borderColor: theme.border, borderWidth: 1 }]} onPress={() => router.push('/onboarding')}>
                  <Plus size={16} color={Brand.green} />
                  <Text style={[styles.actionTxt, { color: theme.text }]} numberOfLines={2}>{t('home.connect_wifi')}</Text>
                </Pressable>
              </View>
            </View>

            {/* Additional devices if any */}
            {sortedDevices.slice(1).map((item) => {
              const tel = telemetryByDevice[item.id];
              const dec = decisionByDevice[item.id];
              const lvl = (dec?.level ?? tel?.alert?.level ?? 0) as 0 | 1 | 2;
              return (
                <Pressable
                  key={item.id}
                  style={[styles.heroCard, { backgroundColor: theme.card, borderColor: theme.border }]}
                  onPress={() => router.push(`/device/${item.id}`)}
                >
                  <View style={{ flex: 1 }}>
                    <View style={styles.cardHeader}>
                      <Text style={[styles.devName, { color: theme.text }]}>{item.name}</Text>
                      <StatusBadge level={lvl} theme={theme} />
                      <Pressable onPress={() => confirmDeleteDevice(item.id, item.name)} hitSlop={8}>
                        <Trash2 size={15} color={Brand.critical} />
                      </Pressable>
                    </View>
                    <Text style={{ color: theme.textMuted, fontSize: 12 }}>{tel?.profile?.code ?? 'VEG'} • {item.id}</Text>
                  </View>
                  <ShelfRing consumedPct={tel?.shelf?.consumed_pct ?? 0} remainingTxt={tel?.shelf?.remaining_txt ?? '--'} level={lvl} size={70} textColor={theme.text} mutedColor={theme.textMuted} />
                </Pressable>
              );
            })}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  brandName: { fontSize: 15, fontWeight: '900' },
  connRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  summaryPills: { flexDirection: 'row', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end', flexShrink: 0 },
  pill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999, fontSize: 10, fontWeight: '800', overflow: 'hidden' },
  empty: { paddingTop: 72, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 },
  emptyTxt: { fontSize: 15, textAlign: 'center', marginBottom: 16 },
  cta: { backgroundColor: Brand.green, paddingHorizontal: 22, paddingVertical: 14, borderRadius: 14 },
  ctaTxt: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
    elevation: 1,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  devName: { fontSize: 17, fontWeight: '900', flexShrink: 1 },
  heroHeadline: { fontSize: 14, fontWeight: '800', marginTop: 6 },
  tilesRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tile: { flex: 1, borderRadius: 14, borderWidth: 1, padding: 11 },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tileLbl: { fontSize: 11, fontWeight: '700' },
  tileVal: { fontSize: 18, fontWeight: '900', marginVertical: 4 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '800', marginBottom: 10 },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionBtn: { width: '48.5%', minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12 },
  cropBtn: { flex: 1, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  actionTxtWhite: { color: '#FFFFFF', fontWeight: '800', fontSize: 12, flexShrink: 1 },
  actionTxt: { fontWeight: '800', fontSize: 12, flexShrink: 1 },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Brand.green,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
});
