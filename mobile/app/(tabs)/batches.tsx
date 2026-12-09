import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import { useAppStore } from '../../src/store/useAppStore';
import { Brand, DarkTheme, LightTheme } from '../../src/theme/tokens';
import { BatchRecord } from '../../src/types/protocol';

export default function BatchesTabScreen() {
  const { t } = useTranslation();
  const darkMode = useAppStore((s) => s.darkMode);
  const theme = darkMode ? DarkTheme : LightTheme;
  const devices = useAppStore((s) => s.devices);
  const token = useAppStore((s) => s.token);

  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!token || devices.length === 0) return;
    setLoading(true);
    try {
      const all = await Promise.all(devices.map((d) => api.listBatches(d.id).catch(() => [])));
      setBatches(all.flat());
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [token, devices.length]);

  const mark = async (b: BatchRecord, outcome: 'good' | 'spoiled' | 'sold_early') => {
    await api.recordBatchOutcome(b.device_id, b.id, outcome).catch(() => {});
    load();
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        data={batches}
        keyExtractor={(b) => String(b.id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        contentContainerStyle={{ padding: 14 }}
        ListEmptyComponent={<Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>No storage batches recorded yet.</Text>}
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 16 }}>
              {item.crop_code} {item.target_days ? `(${item.target_days}d)` : ''} • {item.device_id}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
              Started: {new Date(item.started_at).toLocaleString()}
              {item.outcome ? ` • Outcome: ${item.outcome.toUpperCase()}` : ''}
            </Text>
            {!item.outcome && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <Pressable style={[styles.btn, { borderColor: Brand.fresh }]} onPress={() => mark(item, 'good')}>
                  <Text style={{ color: Brand.fresh, fontWeight: '700', fontSize: 12 }}>{t('batches.mark_good')}</Text>
                </Pressable>
                <Pressable style={[styles.btn, { borderColor: Brand.critical }]} onPress={() => mark(item, 'spoiled')}>
                  <Text style={{ color: Brand.critical, fontWeight: '700', fontSize: 12 }}>{t('batches.mark_spoiled')}</Text>
                </Pressable>
                <Pressable style={[styles.btn, { borderColor: Brand.watch }]} onPress={() => mark(item, 'sold_early')}>
                  <Text style={{ color: Brand.watch, fontWeight: '700', fontSize: 12 }}>{t('batches.mark_sold')}</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 10 },
  btn: { borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
});
