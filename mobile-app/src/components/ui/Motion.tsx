// Static helpers (all animations removed). Fade = gradient substitute built from stacked bands.
import React from 'react';
import { View, Pressable, Image, StyleSheet, StyleProp, ViewStyle } from 'react-native';

export function Fade({ color, from, to, direction = 'down', style, steps = 14 }: {
  color: [number, number, number]; from: number; to: number; direction?: 'down' | 'up'; style?: StyleProp<ViewStyle>; steps?: number;
}) {
  const bands = Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    const a = from + (to - from) * t;
    return <View key={i} style={{ flex: 1, backgroundColor: `rgba(${color[0]},${color[1]},${color[2]},${a.toFixed(3)})` }} />;
  });
  return <View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0 }, style]}>{direction === 'down' ? bands : bands.reverse()}</View>;
}

/** Plain container that reports its layout.y (used for scroll-to-section). */
export function Zone({ children, style, onY }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onY?: (y: number) => void }) {
  return <View style={style} onLayout={onY ? (e) => onY(e.nativeEvent.layout.y) : undefined}>{children}</View>;
}

/** Static image tile (no hover/press image swap). */
export function FlipImage({ primary, style, children, onPress, height }: {
  primary: string; alternate?: string; style?: StyleProp<ViewStyle>; children?: React.ReactNode; onPress?: () => void; height: number;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[{ height, overflow: 'hidden' }, style]}>
      <Image source={{ uri: primary }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
      {children}
    </Pressable>
  );
}
