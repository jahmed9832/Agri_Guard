import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Brand } from '../theme/tokens';

interface Props {
  consumedPct: number;
  remainingTxt: string;
  level: 0 | 1 | 2;
  size?: number;
  textColor?: string;
  mutedColor?: string;
}

export function ShelfRing({
  consumedPct,
  remainingTxt,
  level,
  size = 110,
  textColor = '#0F172A',
  mutedColor = '#64748B',
}: Props) {
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const safePct = typeof consumedPct === 'number' && Number.isFinite(consumedPct) ? consumedPct : 0;
  const pctLeft = Math.max(0, Math.min(100, 100 - safePct));
  const offset = circ * (1 - pctLeft / 100);
  const color = level === 2 ? Brand.critical : level === 1 ? Brand.watch : Brand.fresh;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#CBD5E1"
          strokeOpacity={0.35}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          rotation="-90"
          origin={`${size / 2}, ${size / 2}`}
          fill="none"
        />
      </Svg>
      <View style={styles.center}>
        <Text style={[styles.val, { color: textColor }]} numberOfLines={1}>
          {remainingTxt || '--'}
        </Text>
        <Text style={[styles.sub, { color: mutedColor }]}>{Math.round(pctLeft)}% left</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  center: { position: 'absolute', alignItems: 'center', paddingHorizontal: 8 },
  val: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 11, fontWeight: '600', marginTop: 2 },
});
