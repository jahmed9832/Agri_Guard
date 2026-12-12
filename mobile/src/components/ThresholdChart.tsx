import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polyline, Rect } from 'react-native-svg';
import { AppTheme, Brand } from '../theme/tokens';

interface Props {
  title: string;
  unit: string;
  values: number[];
  minBand?: number;
  maxBand?: number;
  color?: string;
  theme: AppTheme;
}

export function ThresholdChart({
  title,
  unit,
  values,
  minBand,
  maxBand,
  color = Brand.green,
  theme,
}: Props) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const cleanValues = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const w = 310;
  const h = 110;
  const pad = 10;

  if (cleanValues.length < 2) {
    return (
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>Waiting for more samples...</Text>
      </View>
    );
  }

  const allVals = [...cleanValues];
  if (typeof minBand === 'number' && Number.isFinite(minBand)) allVals.push(minBand);
  if (typeof maxBand === 'number' && Number.isFinite(maxBand)) allVals.push(maxBand);
  const lo = Math.min(...allVals) - 1;
  const hi = Math.max(...allVals) + 1;
  const span = Math.max(hi - lo, 0.5);

  const toY = (v: number) => h - pad - ((v - lo) / span) * (h - pad * 2);
  const toX = (i: number) => pad + (i / (cleanValues.length - 1)) * (w - pad * 2);

  const pts = cleanValues.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const bandTop = typeof maxBand === 'number' && Number.isFinite(maxBand) ? toY(maxBand) : pad;
  const bandBot = typeof minBand === 'number' && Number.isFinite(minBand) ? toY(minBand) : h - pad;
  const bandH = Math.max(4, bandBot - bandTop);

  const lastVal = cleanValues[cleanValues.length - 1];
  const inspectVal = selectedIdx !== null && cleanValues[selectedIdx] !== undefined ? cleanValues[selectedIdx] : lastVal;

  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.row}>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.val, { color }]}>
          {inspectVal.toFixed(1)} {unit}
        </Text>
      </View>
      <Pressable
        onPress={(e) => {
          const x = e.nativeEvent.locationX;
          const idx = Math.round(((x - pad) / (w - pad * 2)) * (cleanValues.length - 1));
          setSelectedIdx(Math.max(0, Math.min(cleanValues.length - 1, idx)));
        }}
      >
        <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`}>
          {(minBand !== undefined || maxBand !== undefined) && (
            <Rect
              x={pad}
              y={bandTop}
              width={w - pad * 2}
              height={bandH}
              fill={Brand.green}
              fillOpacity={0.12}
              rx={4}
            />
          )}
          <Polyline fill="none" stroke={color} strokeWidth={2.5} points={pts} />
          {selectedIdx !== null && cleanValues[selectedIdx] !== undefined && (
            <Circle cx={toX(selectedIdx)} cy={toY(cleanValues[selectedIdx])} r={4.5} fill={color} />
          )}
        </Svg>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  title: { fontSize: 14, fontWeight: '700' },
  val: { fontSize: 14, fontWeight: '800' },
});
