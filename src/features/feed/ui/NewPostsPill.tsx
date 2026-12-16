import { ArrowUp } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';

import { useReducedMotion } from 'react-native-reanimated';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';

/** Scrolled further than this, a post arriving on top is out of sight. */
const AWAY = 500;

/** How many posts by others arrived on top while reading further down. `onOffset` takes the list's scrolling. */
export function useNewPosts(posts: Post[] | null) {
  const [count, setCount] = useState(0);
  const away = useRef(false);
  const latest = useRef(0); // the newest post already seen at the top
  const top = posts?.[0] ? Date.parse(posts[0].created_at) : 0;
  const topRef = useRef(top);
  topRef.current = top;
  useEffect(() => {
    if (!away.current || !latest.current) {
      latest.current = top;
      setCount(0);
      return;
    }
    let unseen = 0;
    for (const post of posts ?? []) {
      if (Date.parse(post.created_at) <= latest.current) break;
      if (!post.mine) unseen++;
    }
    setCount(unseen);
  }, [posts, top]);
  const onOffset = useCallback((y: number) => {
    if (away.current === (y > AWAY)) return;
    away.current = y > AWAY;
    if (away.current) return;
    latest.current = topRef.current;
    setCount(0);
  }, []);
  return { count, onOffset };
}

/** "2 new posts" over the list: the list keeps its place, this goes to them. */
export function NewPostsPill({ count, onPress }: { count: number; onPress: () => void }) {
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const drop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!count || reduced) {
      drop.setValue(count ? 1 : 0);
      return;
    }
    Animated.spring(drop, { toValue: 1, friction: 7, tension: 90, useNativeDriver: true }).start();
  }, [count, drop, reduced]);
  if (!count) return null;
  return (
    <Animated.View pointerEvents="box-none" style={[styles.place, { opacity: drop, transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }]}>
      <Pressable testID="feed-new-posts" onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.pill, { backgroundColor: c.primary }, pressed && styles.pressed]}>
        <ArrowUp size={16} color={c.primaryText} strokeWidth={2.6} />
        <Text style={[styles.text, { color: c.primaryText }]}>{count === 1 ? '1 new post' : `${count} new posts`}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', top: spacing.md, left: 0, right: 0, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: spacing.base, borderRadius: radii.pill },
  text: { fontFamily: type.weight.bold, fontSize: 14 },
  pressed: { opacity: 0.85 },
});
