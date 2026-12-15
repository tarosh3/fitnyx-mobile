import { Flame } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { describeLift } from '../model';
import { RouteLine } from './RouteLine';

const DOUBLE_TAP_MS = 280;

/**
 * The picture of a post: a Roam's route, or a workout's top lifts. Double tap
 * gives props (with a big flame); a single tap opens the post.
 */
export function PostHero({ post, onOpen, onDoubleTap }: { post: Post; onOpen?: () => void; onDoubleTap: () => void }) {
  const c = useThemeColors();
  // Large text: the name gets its own line, or only "Ba…" of it fits.
  const large = useWindowDimensions().fontScale > 1.3;
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const burst = useRef(new Animated.Value(0)).current;
  const [bursting, setBursting] = useState(false);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onPress = () => {
    const now = Date.now();
    if (now - last.current < DOUBLE_TAP_MS) {
      last.current = 0;
      if (timer.current) clearTimeout(timer.current);
      setBursting(true);
      burst.setValue(0);
      Animated.sequence([
        Animated.spring(burst, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
        Animated.timing(burst, { toValue: 0, duration: 220, delay: 250, useNativeDriver: true }),
      ]).start(() => setBursting(false));
      onDoubleTap();
      return;
    }
    last.current = now;
    if (onOpen) timer.current = setTimeout(onOpen, DOUBLE_TAP_MS);
  };

  const route = post.roam?.route_polyline;
  const lifts = post.workout?.top ?? [];
  if (!route && !lifts.length) return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityHint="Double tap to give props"
      accessibilityLabel={route ? 'Route' : `Top exercises: ${lifts.map((l) => `${l.name}, ${describeLift(l)}`).join('; ')}`}
      style={[styles.hero, { backgroundColor: c.background }]}>
      {route ? <RouteLine polyline={route} height={170} /> : (
        <View style={styles.lifts}>
          {lifts.map((l, i) => (
            <View key={`${l.name}-${i}`} style={[styles.lift, large && styles.liftLarge, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
              <Text style={[styles.liftName, large && styles.liftNameLarge, { color: c.text }]} numberOfLines={1}>{l.name}</Text>
              <Text style={[styles.liftBest, { color: c.text }]}>{describeLift(l)}</Text>
              <Text style={[styles.liftSets, { color: c.mutedText }]}>{l.sets} {l.sets === 1 ? 'set' : 'sets'}</Text>
            </View>
          ))}
          {post.workout && post.workout.exercise_count > lifts.length ? (
            <Text style={[styles.more, { color: c.mutedText }]}>+{post.workout.exercise_count - lifts.length} more</Text>
          ) : null}
        </View>
      )}
      {bursting ? (
        <Animated.View pointerEvents="none" style={[styles.burst, { opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
          <Flame size={72} color={c.accent} fill={c.accent} strokeWidth={1.5} />
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radii.lg, overflow: 'hidden' },
  lifts: { paddingHorizontal: spacing.base, paddingVertical: spacing.sm },
  lift: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  liftName: { flex: 1, fontFamily: type.weight.medium, fontSize: 15 },
  liftLarge: { flexWrap: 'wrap', paddingVertical: spacing.sm },
  liftNameLarge: { flexBasis: '100%' },
  liftBest: { fontFamily: type.weight.bold, fontSize: 15, fontVariant: ['tabular-nums'] },
  liftSets: { minWidth: 52, textAlign: 'right', fontFamily: type.weight.regular, fontSize: 13 },
  more: { fontFamily: type.weight.medium, fontSize: 13, paddingTop: spacing.xs, paddingBottom: spacing.xs },
  burst: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
