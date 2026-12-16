import React, { memo, useMemo } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

import { decodePolyline } from '@/src/features/roam/geo';
import { projectToBox, thinForDisplay } from '@/src/features/roam/routeGeometry';

/** Project once in SVG coordinates. The viewBox scales without a JS layout pass. */
export const RouteLine = memo(function RouteLine({ polyline, color, ground, full }: {
  polyline: string; color: string; ground: string; full?: boolean;
}) {
  const width = full ? 340 : 180;
  const height = full ? 210 : 160;
  const { path, first, last } = useMemo(() => {
    const points = projectToBox(thinForDisplay(decodePolyline(polyline), full ? 1000 : 300), width, height, 16);
    const path = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
    return { path, first: points[0], last: points[points.length - 1] };
  }, [polyline, width, height, full]);
  if (!first || first === last) return null;
  const line = { d: path, fill: 'none', stroke: color, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg testID="post-route" width="100%" height={full ? height : '100%'} viewBox={`0 0 ${width} ${height}`}>
      <Path {...line} strokeWidth={13} strokeOpacity={0.14} />
      <Path {...line} strokeWidth={4} />
      <Circle cx={first[0]} cy={first[1]} r={6} fill={ground} stroke={color} strokeWidth={3} />
      <Circle cx={last[0]} cy={last[1]} r={6} fill={color} stroke={ground} strokeWidth={3} />
    </Svg>
  );
});
