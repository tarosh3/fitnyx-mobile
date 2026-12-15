import React, { useMemo, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

import { decodePolyline } from '@/src/features/roam/geo';
import { projectToBox, thinForDisplay } from '@/src/features/roam/routeGeometry';
import { useThemeColors } from '@/src/hooks/useThemeColors';

/** A post's route as a line on a plain card: light enough for a scrolling feed (no map tiles). */
export function RouteLine({ polyline, height }: { polyline: string; height: number }) {
  const c = useThemeColors();
  const [width, setWidth] = useState(0);
  const route = useMemo(() => thinForDisplay(decodePolyline(polyline), 300), [polyline]);
  const pts = useMemo(() => projectToBox(route, width, height, 22), [route, width, height]);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const attr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const first = pts[0];
  const last = pts[pts.length - 1];
  return (
    <View onLayout={onLayout} style={[styles.box, { height, backgroundColor: c.background }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {width > 0 && pts.length > 1 ? (
        <Svg width={width} height={height}>
          <Polyline points={attr} fill="none" stroke={c.primary} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={first[0]} cy={first[1]} r={5} fill={c.primary} stroke={c.background} strokeWidth={2} />
          <Circle cx={last[0]} cy={last[1]} r={5} fill={c.text} stroke={c.background} strokeWidth={2} />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', overflow: 'hidden' },
});
