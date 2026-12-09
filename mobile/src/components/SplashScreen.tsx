import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Brand, DarkTheme, LightTheme } from '../theme/tokens';
import { AgriLogo } from './AgriLogo';

interface Props {
  darkMode: boolean;
  statusText: string;
}

export function SplashScreen({ darkMode, statusText }: Props) {
  const theme = darkMode ? DarkTheme : LightTheme;
  const scale = useRef(new Animated.Value(0.85)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 6 }),
      Animated.timing(opacity, { toValue: 1, duration: 500, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <Animated.View style={[styles.center, { opacity, transform: [{ scale }] }]}>
        <View style={[styles.logoRing, { backgroundColor: theme.freshBg, borderColor: Brand.green }]}>
          <AgriLogo size={84} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>AgriGuard</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Smart Cold-Chain & Spoilage AI
        </Text>
      </Animated.View>

      <View style={styles.footer}>
        <View style={[styles.pill, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.dot} />
          <Text style={[styles.statusTxt, { color: theme.textMuted }]}>{statusText}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  center: { alignItems: 'center' },
  logoRing: {
    width: 126,
    height: 126,
    borderRadius: 63,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: { fontSize: 32, fontWeight: '900', letterSpacing: 0.5 },
  subtitle: { fontSize: 14, fontWeight: '600', marginTop: 6 },
  footer: { position: 'absolute', bottom: 48 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Brand.green },
  statusTxt: { fontSize: 13, fontWeight: '700' },
});
