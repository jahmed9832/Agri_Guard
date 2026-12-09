import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

export function AgriLogo({ size = 72 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96">
      <Defs>
        <LinearGradient id="agGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#22C55E" />
          <Stop offset="1" stopColor="#15803D" />
        </LinearGradient>
      </Defs>
      {/* Shield */}
      <Path
        d="M48 6 L84 20 V46 C84 68 68 83 48 90 C28 83 12 68 12 46 V20 Z"
        fill="url(#agGrad)"
      />
      {/* Inner Leaf */}
      <Path
        d="M48 24 C63 26 70 38 66 53 C62 65 50 70 36 66 C32 52 36 33 48 24 Z"
        fill="#FFFFFF"
        fillOpacity={0.95}
      />
      {/* Leaf Vein / Pulse */}
      <Path
        d="M36 66 C44 54 52 43 60 34"
        stroke="#15803D"
        strokeWidth={3.5}
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx={66} cy={26} r={5} fill="#FEF08A" />
    </Svg>
  );
}
