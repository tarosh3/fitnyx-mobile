import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/src/components/ui/Avatar';
import { NotificationBell } from '@/src/features/notifications/ui/NotificationBell';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { spacing, type } from '@/src/styles/tokens';
import type { HomeTab } from '../homeTabs';

const BAR = 28;
const LABEL: Record<HomeTab, string> = { today: 'Today', feed: 'Feed' };

/**
 * Pinned above Home's pages: the tabs as big titles, the bell and the profile.
 * `position` is the page position (0 = first tab), so the bar follows a swipe.
 */
export function HomeHeader({ tabs, tab, onSelect, position, unseen, avatarUrl, name }: {
  tabs: HomeTab[]; tab: HomeTab; onSelect: (tab: HomeTab) => void; position: Animated.AnimatedInterpolation<number>;
  unseen: number; avatarUrl?: string | null; name: string;
}) {
  const c = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [rects, setRects] = useState<Partial<Record<HomeTab, LayoutRectangle>>>({});
  const measured = tabs.length > 1 && tabs.every((t) => rects[t]);
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.xs, paddingLeft: Math.max(insets.left, spacing.base), paddingRight: Math.max(insets.right, spacing.base), backgroundColor: c.background }]}>
      <View style={styles.row}>
        <View style={styles.tabs} accessibilityRole={tabs.length > 1 ? 'tablist' : undefined}>
          {tabs.map((t) => {
            const on = t === tab;
            const fresh = t === 'feed' && unseen > 0;
            return (
              <Pressable key={t} testID={`home-tab-${t}`} onPress={() => onSelect(t)} disabled={tabs.length < 2} hitSlop={{ top: 8, bottom: 8 }}
                accessibilityRole={tabs.length > 1 ? 'tab' : 'header'} accessibilityState={tabs.length > 1 ? { selected: on } : undefined}
                accessibilityLabel={fresh ? `${LABEL[t]}, ${unseen} new ${unseen === 1 ? 'post' : 'posts'}` : LABEL[t]}
                onLayout={(e) => { const { layout } = e.nativeEvent; setRects((r) => ({ ...r, [t]: layout })); }}
                style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
                <Text maxFontSizeMultiplier={1.2} style={[styles.label, { color: on ? c.text : c.mutedText }]}>{LABEL[t]}</Text>
                {fresh ? (
                  <View testID="home-feed-new" style={[styles.badge, { backgroundColor: c.primary }]}>
                    <Text allowFontScaling={false} style={[styles.badgeText, { color: c.primaryText }]}>{unseen > 9 ? '9+' : unseen}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
          {measured ? (
            <Animated.View pointerEvents="none" style={[styles.bar, { backgroundColor: c.accent, transform: [{
              translateX: position.interpolate({ inputRange: tabs.map((_, i) => i), outputRange: tabs.map((t) => rects[t]!.x), extrapolate: 'clamp' }),
            }] }]} />
          ) : null}
        </View>
        <NotificationBell />
        {/* The profile is a tab: switch to it like the dock does (reset the stack, then replace),
            so back doesn't walk through a pushed copy. /profile is the edit form. */}
        <Pressable testID="home-profile" accessibilityRole="button" accessibilityLabel="Open your profile" hitSlop={4}
          onPress={() => { if (router.canDismiss()) router.dismissAll(); router.replace('/me'); }}
          style={({ pressed }) => pressed && styles.pressed}>
          <Avatar uri={avatarUrl} name={name} size={44} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { zIndex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, width: '100%', maxWidth: 600, alignSelf: 'center', minHeight: 56 },
  tabs: { flex: 1, flexDirection: 'row', gap: spacing.lg },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 6 },
  label: { fontFamily: type.weight.extrabold, fontSize: 28, lineHeight: 36, letterSpacing: -0.9 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: type.weight.extrabold, fontSize: type.size.micro },
  bar: { position: 'absolute', left: 0, bottom: 0, width: BAR, height: 4, borderRadius: 2 },
  pressed: { opacity: 0.75 },
});
