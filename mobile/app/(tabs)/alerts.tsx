import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import { StatusBadge } from '../../src/components/StatusBadge';
import { useAppStore } from '../../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../../src/theme/tokens';
import { AlertItem } from '../../src/types/protocol';

export default function AlertsTabScreen() {
  const { t } = useTranslation();
  const darkMode = useAppStore((s) => s.darkMode);
  const theme = darkMode ? DarkTheme : LightTheme;
  const language = useAppStore((s) => s.language);
  const token = useAppStore((s) => s.token);

  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!token) return;
    setLoading(true);
    try {
      setAlerts(await api.listAlerts());
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [token]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        data={alerts}
        keyExtractor={(a) => String(a.id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        contentContainerStyle={{ padding: 14 }}
        ListEmptyComponent={<Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>{t('alerts.empty')}</Text>}
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={[styles.row, { gap: 8 }]}>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15, flex: 1 }}>
                {item.device_id} • {item.msg}
              </Text>
              <StatusBadge level={(item.level as 0 | 1 | 2) || 1} theme={theme} />
            </View>
            <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>
              {language === 'bn' ? item.advice_bn : item.advice_en}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              {!item.acked_at && (
                <Pressable style={[styles.btn, { borderColor: Brand.green }]} onPress={() => api.ackAlert(item.id).then(load)}>
                  <Text style={{ color: Brand.green, fontWeight: '700' }}>{t('detail.ack')}</Text>
                </Pressable>
              )}
              {!item.resolved_at && (
                <Pressable style={[styles.btn, { borderColor: theme.textMuted }]} onPress={() => api.resolveAlert(item.id).then(load)}>
                  <Text style={{ color: theme.textMuted, fontWeight: '700' }}>{t('detail.resolve')}</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btn: { borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
});
