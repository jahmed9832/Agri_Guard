import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Activity, Droplets, Flame, Plus, Settings2, Sliders, Thermometer, VolumeX, Wifi, WifiOff } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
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
import { useAppStore } from '../../src/store/useAppStore';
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
  const localIp = useAppStore((s) => s.localIp);
  const deviceKey = useAppStore((s) => s.deviceKey);
  const devices = useAppStore((s) => s.devices);
  const setDevices = useAppStore((s) => s.setDevices);
  const setAuth = useAppStore((s) => s.setAuth);
  const telemetryByDevice = useAppStore((s) => s.telemetryByDevice);
  const decisionByDevice = useAppStore((s) => s.decisionByDevice);
  const lastSeenByDevice = useAppStore((s) => s.lastSeenByDevice);
  const historyByDevice = useAppStore((s) => s.historyByDevice);

  const [refreshing, setRefreshing] = useState(false);

  const loadDevices = async () => {
    setRefreshing(true);
    try {
      if (!useAppStore.getState().token) {
        const guest = await api.guestSession();
        await setAuth(guest.access_token, guest.user_id, guest.name);
      }
      const list = await api.listDevices();
      setDevices(list);
    } catch {}
    setRefreshing(false);
  };

  useEffect(() => {
    loadDevices();
  }, [token]);

  const sortedDevices = [...devices].sort((a, b) => {
    const la = decisionByDevice[a.id]?.level ?? telemetryByDevice[a.id]?.alert?.level ?? 0;
    const lb = decisionByDevice[b.id]?.level ?? telemetryByDevice[b.id]?.alert?.level ?? 0;
    return lb - la;
  });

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

  const quickCmd = async (cmd: string, payload: Record<string, any> = {}) => {
    if (!primary) return;
    try {
      if (localMode) {
        await api.localSendCmd(localIp, deviceKey, { cmd, ...payload });
      } else {
        await api.sendCommand(primary.id, cmd, payload);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e: any) {
      Alert.alert('Command Error', e.message);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Brand + Connection + Summary Strip */}
      <View style={[styles.topStrip, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.brandRow}>
          <AgriLogo size={28} />
          <View style={{ flexShrink: 1 }}>
            <Text style={[styles.brandName, { color: theme.text }]} numberOfLines={1}>
              {t('app_name')}
            </Text>
            <View style={styles.connRow}>
              {wsConnected ? <Wifi size={12} color={Brand.fresh} /> : <WifiOff size={12} color={Brand.watch} />}
              <Text style={{ color: theme.textMuted, fontWeight: '700', fontSize: 11 }} numberOfLines={1}>
                {localMode ? t('status.local_mode') : wsConnected ? t('status.online') : t('status.offline')}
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
        contentContainerStyle={{ padding: 14, paddingBottom: Math.max(insets.bottom, 20) + 76 }}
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
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                  {pTel?.profile?.code ?? 'VEG'} • {primary.id}
                  {pSecAgo !== null ? ` • ${t('status.last_seen', { sec: pSecAgo })}` : ''}
                </Text>
                <Text style={[styles.heroHeadline, { color: pLvl === 2 ? Brand.critical : Brand.green }]} numberOfLines={1}>
                  {pDec?.msg2 || pTel?.alert?.sub || 'Connecting...'}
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
                  {pTel?.sensors?.temp_base ? `Base ${pTel.sensors.temp_base}°C` : `Max ${pTel?.profile?.temp_max ?? 28}°C`}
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
                  {pTel?.sensors?.dew_c !== null && pTel?.sensors?.dew_c !== undefined ? `Dew ${pTel.sensors.dew_c.toFixed(1)}°C` : `Max ${pTel?.profile?.hum_max ?? 90}%`}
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
              title={`${t('home.temp')} (Live)`}
              unit="°C"
              values={pHist.map((h) => h.temp ?? 0)}
              minBand={pTel?.profile?.temp_min}
              maxBand={pTel?.profile?.temp_max}
              color="#EF4444"
              theme={theme}
            />

            {/* Quick Actions Grid */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Quick Actions</Text>
              <View style={styles.actionsGrid}>
                <Pressable style={[styles.actionBtn, { backgroundColor: Brand.green }]} onPress={() => router.push(`/device/${primary.id}`)}>
                  <Activity size={16} color="#FFFFFF" />
                  <Text style={styles.actionTxtWhite}>Full Monitor & Analysis</Text>
                </Pressable>
                <Pressable style={[styles.actionBtn, { backgroundColor: theme.cardAlt, borderColor: theme.border, borderWidth: 1 }]} onPress={() => quickCmd('calibrate')}>
                  <Sliders size={16} color={theme.text} />
                  <Text style={[styles.actionTxt, { color: theme.text }]}>Calibrate Room</Text>
                </Pressable>
                <Pressable style={[styles.actionBtn, { backgroundColor: theme.cardAlt, borderColor: theme.border, borderWidth: 1 }]} onPress={() => quickCmd('mute', { value: !(pTel?.alert?.muted ?? false) })}>
                  <VolumeX size={16} color={theme.text} />
                  <Text style={[styles.actionTxt, { color: theme.text }]}>{pTel?.alert?.muted ? t('detail.unmute') : t('detail.mute')}</Text>
                </Pressable>
                <Pressable style={[styles.actionBtn, { backgroundColor: theme.cardAlt, borderColor: theme.border, borderWidth: 1 }]} onPress={() => router.push('/onboarding')}>
                  <Settings2 size={16} color={theme.text} />
                  <Text style={[styles.actionTxt, { color: theme.text }]}>Connect / Wi-Fi</Text>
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

      <Pressable style={styles.fab} onPress={() => router.push('/onboarding')}>
        <Plus color="#FFFFFF" size={28} />
      </Pressable>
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
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  brandName: { fontSize: 15, fontWeight: '900' },
  connRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  summaryPills: { flexDirection: 'row', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' },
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
  actionBtn: { width: '48%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 12 },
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
