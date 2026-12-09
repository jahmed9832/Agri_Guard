import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { AppTheme, Brand } from '../theme/tokens';

export function StatusBadge({ level, theme }: { level: 0 | 1 | 2; theme: AppTheme }) {
  const { t } = useTranslation();
  const cfg =
    level === 2
      ? { bg: theme.alertBg, fg: Brand.critical, label: t('status.critical') }
      : level === 1
      ? { bg: theme.watchBg, fg: Brand.watch, label: t('status.watch') }
      : { bg: theme.freshBg, fg: Brand.fresh, label: t('status.fresh') };

  return (
    <View style={[styles.badge, { backgroundColor: cfg.bg }]}>
      <Text style={[styles.txt, { color: cfg.fg }]}>{cfg.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  txt: { fontSize: 12, fontWeight: '800' },
});
