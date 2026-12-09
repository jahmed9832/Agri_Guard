import { useRouter } from 'expo-router';
import { Plus, Wifi, WifiOff } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../../src/api/client';
import { ShelfRing } from '../../src/components/ShelfRing';
import { StatusBadge } from '../../src/components/StatusBadge';
import { useAppStore } from '../../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../../src/theme/tokens';

export default function HomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const darkMode = useAppStore((s) => s.darkMode);
  const theme = darkMode ? DarkTheme : LightTheme;

  const token = useAppStore((s) => s.token);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const localMode = useAppStore((s) => s.localMode);
  const devices = useAppStore((s) => s.devices);
  const setDevices = useAppStore((s) => s.setDevices);
  const telemetryByDevice = useAppStore((s) => s.telemetryByDevice);
  const decisionByDevice = useAppStore((s) => s.decisionByDevice);
  const lastSeenByDevice = useAppStore((s) => s.lastSeenByDevice);

  const [refreshing, setRefreshing] = useState(false);

  const loadDevices = async () => {
    if (!token) return;
    setRefreshing(true);
    try {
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

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Connection & Summary Strip */}
      <View style={[styles.topStrip, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.connRow}>
          {wsConnected ? <Wifi size={16} color={Brand.fresh} /> : <WifiOff size={16} color={Brand.watch} />}
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>
            {localMode ? t('status.local_mode') : wsConnected ? t('status.online') : t('status.offline')}
          </Text>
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

      {!token && !localMode ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTxt, { color: theme.textMuted }]}>{t('onboarding.welcome')}</Text>
          <Pressable style={styles.cta} onPress={() => router.push('/onboarding')}>
            <Text style={styles.ctaTxt}>{t('onboarding.login')} / {t('onboarding.pair_title')}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={sortedDevices}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadDevices} />}
          contentContainerStyle={{ padding: 14, paddingBottom: 90 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={[styles.emptyTxt, { color: theme.textMuted }]}>{t('home.no_devices')}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const tel = telemetryByDevice[item.id];
            const dec = decisionByDevice[item.id];
            const lvl = (dec?.level ?? tel?.alert?.level ?? 0) as 0 | 1 | 2;
            const lastMs = lastSeenByDevice[item.id];
            const secAgo = lastMs ? Math.max(0, Math.round((Date.now() - lastMs) / 1000)) : null;

            return (
              <Pressable
                style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}
                onPress={() => router.push(`/device/${item.id}`)}
              >
                <View style={styles.cardLeft}>
                  <View style={styles.cardHeader}>
                    <Text style={[styles.devName, { color: theme.text }]}>{item.name}</Text>
                    <StatusBadge level={lvl} theme={theme} />
                  </View>
                  <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                    {tel?.profile?.code ?? 'VEG'} • {item.id}
                    {secAgo !== null ? ` • ${t('status.last_seen', { sec: secAgo })}` : ''}
                  </Text>
                  <View style={styles.metricsRow}>
                    <Text style={[styles.metric, { color: theme.text }]}>
                      {t('home.temp')}: {tel?.sensors?.temp_c !== null && tel?.sensors?.temp_c !== undefined ? `${tel.sensors.temp_c.toFixed(1)}°C` : '--'}
                    </Text>
                    <Text style={[styles.metric, { color: theme.text }]}>
                      {t('home.hum')}: {tel?.sensors?.hum_pct !== null && tel?.sensors?.hum_pct !== undefined ? `${tel.sensors.hum_pct.toFixed(0)}%` : '--'}
                    </Text>
                    <Text style={[styles.metric, { color: theme.text }]}>
                      {t('home.risk')}: {dec ? `${Math.round(dec.risk * 100)}%` : '--'}
                    </Text>
                  </View>
                </View>
                <ShelfRing
                  consumedPct={tel?.shelf?.consumed_pct ?? 0}
                  remainingTxt={tel?.shelf?.remaining_txt ?? '--'}
                  level={lvl}
                  size={84}
                  textColor={theme.text}
                  mutedColor={theme.textMuted}
                />
              </Pressable>
            );
          }}
        />
      )}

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
  },
  connRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryPills: { flexDirection: 'row', gap: 6 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, fontSize: 11, fontWeight: '800', overflow: 'hidden' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyTxt: { fontSize: 15, textAlign: 'center', marginBottom: 16 },
  cta: { backgroundColor: Brand.green, paddingHorizontal: 22, paddingVertical: 14, borderRadius: 14 },
  ctaTxt: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  cardLeft: { flex: 1, paddingRight: 10 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  devName: { fontSize: 17, fontWeight: '800' },
  metricsRow: { flexDirection: 'row', gap: 10, marginTop: 10, flexWrap: 'wrap' },
  metric: { fontSize: 13, fontWeight: '700' },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: Brand.green,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
  },
});
