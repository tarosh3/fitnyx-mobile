import { LinearGradient } from 'expo-linear-gradient';
import { Bike, Dumbbell, Flame } from 'lucide-react-native';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { ActivityTypeIcon } from '@/src/features/roam/components/ActivityTypeIcon';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { radii, type } from '@/src/styles/tokens';
import { coverTitle, heroStats, kindLabel, postHighlight } from '../model';
import { LiftList } from './LiftList';
import { RouteLine } from './RouteLine';

const DOUBLE_TAP_MS = 220;

/**
 * The picture of a post: what it was, the number that matters most, and a
 * Roam's route or a workout's exercises. Double tap gives props (with a big
 * flame); a single tap opens the post.
 */
export function PostHero({ post, onOpen, onDoubleTap, full }: { post: Post; onOpen?: () => void; onDoubleTap: () => void; full?: boolean }) {
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const burst = useRef(new Animated.Value(0)).current;
  const [bursting, setBursting] = useState(false);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onPress = () => {
    const now = Date.now();
    if (last.current && now - last.current < DOUBLE_TAP_MS) {
      last.current = 0;
      if (timer.current) clearTimeout(timer.current);
      onDoubleTap();
      if (reduced) return;
      setBursting(true);
      burst.setValue(0);
      Animated.sequence([
        Animated.spring(burst, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
        Animated.timing(burst, { toValue: 0, duration: 220, delay: 250, useNativeDriver: true }),
      ]).start(({ finished }) => { if (finished) setBursting(false); });
      return;
    }
    last.current = now;
    if (onOpen) timer.current = setTimeout(onOpen, DOUBLE_TAP_MS);
  };

  const tone = !post.roam ? c.feed.workout : post.roam.activity_type === 'cycle' ? c.feed.ride : c.feed.stride;
  const stats = useMemo(() => heroStats({ roam: post.roam, workout: post.workout }), [post.roam, post.workout]);
  const title = coverTitle(post);
  const activity = kindLabel(post);
  if (!stats) return <Text style={[styles.title, { color: c.text }]} onPress={onOpen}>{title}</Text>;
  return (
    <View style={[styles.hero, { backgroundColor: tone.to }]}>
      <Pressable testID={`post-hero-${post.id}`} onPress={onPress} accessibilityRole="button"
        accessibilityHint={onOpen ? 'Opens the post. Double tap the picture to give props.' : 'Double tap the picture to give props.'}
        accessibilityLabel={[title, activity, postHighlight(post), ...[stats.main, ...stats.rest].map((s) => `${s.label} ${s.value}`)].filter(Boolean).join(', ')}
        style={({ pressed }) => pressed && styles.pressed}>
        <Poster activity={activity} title={title} workout={post.workout} roam={post.roam} showMap={post.show_map} stats={stats} full={full} />
      </Pressable>
      {post.workout ? <LiftList post={post} full={full} onOpen={onOpen} accent={tone.accent} /> : null}
      {bursting ? (
        <Animated.View pointerEvents="none" style={[styles.burst, { opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
          <Flame size={84} color={tone.accent} fill={tone.accent} strokeWidth={1.5} />
        </Animated.View>
      ) : null}
    </View>
  );
}

// One path for the terrain texture. Only RouteLine uses actual location data.
const contours = Array.from({ length: 22 }, (_, i) => {
  const y = 10 * i - 60;
  return `M30 ${y + 144} C135 ${y + 58} 178 ${y + 169} 226 ${y + 51} S325 ${y + 63} 400 ${y - 26}`;
}).join('');

const Poster = memo(function Poster({ roam, workout, title, activity, stats, showMap, full }: Pick<Post, 'roam' | 'workout'> & {
  title: string; activity: string; stats: NonNullable<ReturnType<typeof heroStats>>; showMap: boolean; full?: boolean;
}) {
  const c = useThemeColors();
  const { width, fontScale } = useWindowDimensions();
  const ride = roam?.activity_type === 'cycle';
  const tone = !roam ? c.feed.workout : ride ? c.feed.ride : c.feed.stride;
  const route = showMap && roam?.route_polyline;
  const wide = !!route && full;
  const compact = width < 370 || fontScale > 1.2;
  const bench = /press|bench|chest|row|pull/i.test(workout?.top[0]?.name ?? '');
  const photo = !roam && !!workout?.volume_kg;
  const minHeight = Math.max(180, Math.min(242, (width - 32) * 0.53));

  return (
    <View style={[styles.poster, { minHeight }, compact && styles.compact]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {photo ? (
          <>
            <Image source={bench ? require('@/assets/images/home-workout-hero.jpg') : require('@/assets/images/workouts/training-hero.jpg')}
              fadeDuration={0} resizeMode="cover" style={styles.photo} />
            <LinearGradient colors={c.feed.photo.side} start={{ x: 0, y: 0 }} end={{ x: 0.82, y: 0 }} style={StyleSheet.absoluteFill} />
          </>
        ) : (
          <LinearGradient colors={[tone.to, tone.from]} start={{ x: 0.16, y: 0.7 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 360 200" preserveAspectRatio="none">
              <Path d={contours} fill="none" stroke={tone.accent} strokeOpacity={0.14} strokeWidth={1} />
            </Svg>
          </LinearGradient>
        )}
        <LinearGradient colors={['transparent', photo ? c.feed.photo.foot : tone.to]} style={styles.shade} />
      </View>

      <View style={styles.intro}>
        <View style={styles.eyebrow}>
          {roam ? <ActivityTypeIcon type={roam.activity_type} color={tone.accent} size={16} /> : <Dumbbell size={16} color={tone.accent} />}
          <Text maxFontSizeMultiplier={1.2} style={[styles.kind, { color: tone.accent }]}>{activity}</Text>
        </View>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={full ? undefined : 2}
          style={[styles.title, { color: c.feed.text, textShadowColor: c.feed.textShadow }, compact && styles.smallTitle, !wide && !photo && styles.shortTitle]}>{title}</Text>
      </View>
      {!photo ? (
        <View pointerEvents="none" style={wide ? styles.wide : styles.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {route ? <RouteLine polyline={route} full={full} color={tone.accent} ground={tone.to} />
            : ride ? <Bike size={110} color={tone.accent} strokeWidth={1.35} />
              : <Image source={roam ? require('@/assets/images/workouts/cardio-shoe.png') : require('@/assets/images/profile/training.png')}
                  resizeMode="contain" fadeDuration={0} style={styles.gear} />}
        </View>
      ) : null}
      <View style={styles.stats}>
        {[stats.main, ...stats.rest].map(({ value, label }, i) => {
          const [num, unit] = value.split(' ');
          return (
            <View key={label} style={[styles.stat, !i && styles.first, i === 1 && styles.middle, !!i && { borderLeftColor: c.feed.chip, borderLeftWidth: 1, paddingLeft: compact ? 10 : 16 }]}>
              <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={[styles.number, { color: c.feed.text }, compact && styles.smallNumber]}>
                {num}{unit ? <Text style={styles.unit}> {unit}</Text> : null}
              </Text>
              <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color: c.feed.muted }]}>{label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  hero: { borderRadius: radii.xl, overflow: 'hidden' },
  poster: { padding: 18, justifyContent: 'space-between', gap: 28, overflow: 'hidden' },
  compact: { padding: 14 },
  pressed: { opacity: 0.88 },
  photo: { width: '100%', height: '100%' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '68%' },
  intro: { gap: 6 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  kind: { fontFamily: type.weight.bold, fontSize: 12, letterSpacing: 1.35, textTransform: 'uppercase' },
  title: { fontFamily: type.weight.extrabold, fontSize: 26, lineHeight: 31, letterSpacing: -0.85, textShadowRadius: 5 },
  smallTitle: { fontSize: 22, lineHeight: 27, letterSpacing: -0.6 },
  shortTitle: { width: '58%' },
  art: { position: 'absolute', top: 4, bottom: 66, right: 6, width: '42%', alignItems: 'center', justifyContent: 'center' },
  gear: { width: '95%', height: '94%' },
  wide: { width: '100%' },
  stats: { flexDirection: 'row', alignItems: 'center' },
  stat: { flex: 1, gap: 3, paddingRight: 3 },
  first: { flex: 1.31 },
  middle: { flex: 1.22 },
  number: { fontFamily: type.weight.bold, fontSize: 23, letterSpacing: -0.6, includeFontPadding: false },
  smallNumber: { fontSize: 20 },
  unit: { fontFamily: type.weight.semibold, fontSize: 15, letterSpacing: -0.2 },
  label: { fontFamily: type.weight.medium, fontSize: 13 },
  burst: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
