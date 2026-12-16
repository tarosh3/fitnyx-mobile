import { ChevronDown, ChevronUp } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post, PostLift } from '@/src/lib/api/posts';
import { spacing, type } from '@/src/styles/tokens';
import { describeLift, postLifts } from '../model';

// Keep an expanded post open when FlatList recycles its row.
const opened = new Set<string>();

/** One lift on the feed. Tapping the strip reveals every set summary. */
export function LiftList({ post, full, onOpen, accent }: { post: Post; full?: boolean; onOpen?: () => void; accent: string }) {
  const c = useThemeColors();
  const [open, setOpen] = useState(() => opened.has(post.id));
  const [touched, setTouched] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const large = fontScale > 1.2 || width < 365;
  const lifts = postLifts(post);
  const first = lifts[0];
  if (!first) return null;
  const total = Math.max(post.workout?.exercise_count ?? 0, lifts.length);
  const toggle = () => {
    // Older saved copies only contain the first three. Re-read on the post page.
    if (lifts.length < total) return onOpen?.();
    if (open) opened.delete(post.id);
    else opened.add(post.id);
    setTouched(true);
    setOpen(!open);
  };
  const Chevron = open ? ChevronUp : ChevronDown;
  const summary = open ? 'Show less' : `Show all ${total} exercises`;
  const rows = () => lifts.map((l, i) => <Lift key={i} lift={l} large={large} />);
  return (
    <View style={[styles.list, { borderTopColor: c.feed.line }]}>
      {full || total === 1 ? rows() : (
        <>
          <Pressable testID={`post-lifts-${post.id}`} onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }}
            accessibilityLabel={open ? summary : `${first.name}, ${describeLift(first)}. ${summary}`}
            style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
            {open ? <Text style={[styles.summary, { color: accent }]}>{total} exercises</Text> : (
              <>
                <View style={[styles.pair, large && styles.liftLarge]}>
                  <Text numberOfLines={2} style={[styles.summary, large && styles.nameLarge, { color: c.feed.text }]}>{first.name}</Text>
                  <Text style={[styles.best, large && styles.bestLarge, { color: c.feed.text }]}>{describeLift(first)}</Text>
                </View>
                <Text maxFontSizeMultiplier={1.2} style={[styles.extra, styles.pill, { color: accent, backgroundColor: c.feed.line }]}>{total - 1} more</Text>
              </>
            )}
            {open ? <Text style={[styles.extra, { color: accent }]}>{summary}</Text> : null}
            <Chevron size={17} color={accent} strokeWidth={2.4} />
          </Pressable>
          {touched ? <Details open={open}>{rows()}</Details> : open ? rows() : null}
        </>
      )}
      {full && lifts.length < total ? (
        <Text style={[styles.sets, styles.missing, { color: c.feed.muted }]}>{total - lifts.length} more, shown once you’re online</Text>
      ) : null}
    </View>
  );
}

/** Measure only after the first expansion. Actual height depends on font scale
 * and the exercise names. The animation runs on the UI thread. */
function Details({ open, children }: { open: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const measured = useSharedValue(0);
  const animated = useAnimatedStyle(() => ({ height: withTiming(open ? measured.value : 0, { duration: 210 }) }));
  if (reduced) return open ? <View>{children}</View> : null;
  return (
    <Animated.View style={[styles.clip, animated]} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
      <View style={styles.measure} onLayout={(event) => { measured.value = event.nativeEvent.layout.height; }}>
        {children}
      </View>
    </Animated.View>
  );
}

const Lift = React.memo(function Lift({ lift, large }: { lift: PostLift; large: boolean }) {
  const c = useThemeColors();
  // Large text: the name gets its own line, or only "Ba…" of it fits.
  return (
    <View style={[styles.lift, large && styles.liftLarge, { borderTopColor: c.feed.line }]} accessible>
      <View style={[styles.name, large && styles.nameLarge]}>
        <Text style={[styles.title, { color: c.feed.text }]} numberOfLines={2}>{lift.name}</Text>
        <Text style={[styles.sets, { color: c.feed.muted }]}>{lift.sets} {lift.sets === 1 ? 'set' : 'sets'}</Text>
      </View>
      <Text style={[styles.best, { color: c.feed.text }, large && styles.bestLarge]}>{describeLift(lift)}</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.base, borderTopWidth: StyleSheet.hairlineWidth },
  lift: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 39, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
  liftLarge: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  name: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6 },
  nameLarge: { flex: 0 },
  title: { fontFamily: type.weight.semibold, fontSize: 14, lineHeight: 20 },
  sets: { fontFamily: type.weight.regular, fontSize: 12, lineHeight: 16 },
  best: { maxWidth: '55%', fontFamily: type.weight.bold, fontSize: 14, fontVariant: ['tabular-nums'] },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingVertical: 8 },
  pair: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  bestLarge: { maxWidth: '100%' },
  pill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 24, overflow: 'hidden' },
  summary: { flex: 1, fontFamily: type.weight.semibold, fontSize: 14, lineHeight: 20 },
  extra: { fontFamily: type.weight.semibold, fontSize: 13, marginLeft: 4 },
  clip: { overflow: 'hidden' },
  measure: { position: 'absolute', top: 0, left: 0, right: 0, paddingBottom: 5 },
  missing: { paddingVertical: spacing.md, textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
