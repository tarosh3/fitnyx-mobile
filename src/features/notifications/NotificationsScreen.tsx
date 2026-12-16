import { useFocusEffect, useRouter } from 'expo-router';
import { CheckCheck, ChevronLeft, MoreHorizontal } from 'lucide-react-native';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import type { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { bottomNavClearance } from '@/src/components/navigation/bottomNavLayout';
import { Skeleton } from '@/src/components/ui/Skeleton';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { AppNotification } from '@/src/lib/api/notifications';
import { haptic } from '@/src/lib/haptics';
import { useWorkoutOverlayInset } from '@/src/providers/WorkoutOverlayProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { useNotifications } from './data';
import { groupNotifications, notificationTarget, type InboxFilter } from './model';
import { InboxMenu, type Menu } from './ui/InboxMenu';
import { NotificationRow } from './ui/NotificationRow';

const filters = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'invites', label: 'Invites' },
] as const;

export function NotificationsScreen() {
  const c = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const workout = useWorkoutOverlayInset();
  const { data, change, loading, failed, refresh, hasMore: hasNextPage, loadMore, moreFailed, loadingMore } = useNotifications();
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [menu, setMenu] = useState<Menu | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const revealed = useRef<SwipeableMethods | null>(null);
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []));
  const sections = useMemo(() => groupNotifications(data?.notifications ?? [], filter, now), [data, filter, now]);
  const unread = data?.unread_count ?? 0;
  const hasMore = hasNextPage && (filter !== 'unread' || unread > sections.reduce((sum, section) => sum + section.data.length, 0));
  const hasRead = !!data?.notifications.some((item) => item.read);
  const onReveal = useCallback((row: SwipeableMethods | null) => {
    if (row !== revealed.current) revealed.current?.close();
    revealed.current = row;
  }, []);
  const options = useCallback((item: AppNotification) => {
    onReveal(null);
    setMenu({ item });
  }, [onReveal]);
  const askDelete = useCallback((item: AppNotification) => setMenu({ item, confirm: true }), []);
  const open = useCallback((item: AppNotification) => {
    onReveal(null);
    if (!item.read) change({ type: 'read', id: item.id, read: true, quiet: true });
    const target = notificationTarget(item);
    if (target !== '/notifications') router.push(target as never);
  }, [change, onReveal, router]);
  const markAll = () => {
    haptic.light();
    change({ type: 'readAll' });
  };
  const pull = async () => {
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  };
  const renderItem = useCallback(({ item }: { item: AppNotification }) => (
    <NotificationRow item={item} now={now} open={open} options={options} remove={askDelete} onReveal={onReveal} />
  ), [open, options, askDelete, onReveal, now]);

  return (
    <View style={[styles.screen, { backgroundColor: c.background, paddingTop: insets.top + spacing.sm,
      paddingHorizontal: Math.max(spacing.base, insets.left, insets.right) }]}>
      <View style={styles.column}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="Go back" accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
            style={({ pressed }) => [styles.circle, { backgroundColor: c.card }, pressed && styles.pressed]}>
            <ChevronLeft size={23} color={c.text} />
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.25}
            style={[styles.title, { color: c.text }]}>Notifications</Text>
          {unread || hasRead ? (
            <Pressable testID="manage-notifications" accessibilityRole="button" accessibilityLabel="Manage notifications"
              onPress={() => { onReveal(null); setMenu('manage'); }}
              style={({ pressed }) => [styles.circle, { backgroundColor: c.card }, pressed && styles.pressed]}>
              <MoreHorizontal size={22} color={c.text} />
            </Pressable>
          ) : null}
        </View>
        <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: c.surface, borderColor: c.border }]}>
          {filters.map(({ key, label }) => {
            const active = key === filter;
            const count = key === 'unread' ? unread : 0;
            return (
              <Pressable key={key} testID={`notifications-${key}`} accessibilityRole="tab" accessibilityState={{ selected: active }}
                accessibilityLabel={count ? `${count} unread` : label}
                onPress={() => { if (!active) { onReveal(null); haptic.light(); setFilter(key); } }}
                style={({ pressed }) => [styles.tab, active && { backgroundColor: c.primary }, pressed && styles.pressed]}>
                <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color: active ? c.primaryText : c.mutedText }]}>{label}</Text>
                {count > 0 ? (
                  <View style={[styles.count, { backgroundColor: active ? c.primaryText : c.accentSoft }]}>
                    <Text allowFontScaling={false} style={[styles.countText, { color: active ? c.primary : c.accent }]}>{count > 99 ? '99+' : count}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <SectionList<AppNotification>
          key={filter} testID="notifications-list" style={styles.list} sections={sections} renderItem={renderItem} keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: bottomNavClearance(insets.bottom) + spacing.xl + workout }}
          stickySectionHeadersEnabled={false} showsVerticalScrollIndicator={false}
          initialNumToRender={9} windowSize={7} maxToRenderPerBatch={6}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={c.accent} colors={[c.accent]} />}
          onScrollBeginDrag={() => onReveal(null)}
          onEndReached={hasMore && sections.length && !moreFailed && !loadingMore ? () => void loadMore() : undefined}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={failed && data ? (
            <Pressable onPress={pull} accessibilityRole="button" style={styles.retry}>
              <Text style={[styles.small, { color: c.mutedText }]}>Showing saved notifications. Tap to retry.</Text>
            </Pressable>
          ) : null}
          renderSectionHeader={({ section }) => (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={[styles.heading, { color: c.text }]}>{section.title}</Text>
              {section.title === sections[0].title && filter !== 'invites' && unread > 0 ? (
                <Pressable accessibilityRole="button" testID="notifications-read-all" onPress={markAll}
                  style={({ pressed }) => [styles.readAll, pressed && styles.pressed]}>
                  <CheckCheck size={17} color={c.accent} />
                  <Text style={[styles.small, { color: c.accent }]}>Mark all read</Text>
                </Pressable>
              ) : null}
            </View>
          )}
          ListEmptyComponent={loading ? <Loading /> : !data ? (
            <IllustratedEmpty art="start" title="Couldn’t load notifications" detail="Check your connection and try again." action="Try again" onAction={pull} />
          ) : hasMore ? (
            <IllustratedEmpty art="feedFriends" title={filter === 'invites' ? 'No recent invites' : 'More notifications available'}
              detail="Check older notifications below." />
          ) : filter === 'all' ? (
            <IllustratedEmpty art="community" title="Nothing yet" detail="Friend requests, comments, Props and squad updates will appear here."
              action="Find friends" onAction={() => router.push('/friends?tab=find')} />
          ) : (
            <IllustratedEmpty art={filter === 'unread' ? 'feedNothingYet' : 'feedFriends'}
              title={filter === 'unread' ? 'You’re all caught up' : 'No invites yet'}
              detail={filter === 'invites' ? 'Friend requests and squad invites appear here.' : undefined}
              action="See all notifications" onAction={() => setFilter('all')} />
          )}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={c.accent} style={styles.retry} /> : hasMore ? (
            <Pressable testID="notifications-more" accessibilityRole="button" onPress={() => void loadMore()} style={styles.retry}>
              <Text style={[styles.small, { color: c.accent }]}>{moreFailed ? 'Couldn’t load more. Try again' : 'Load older notifications'}</Text>
            </Pressable>
          ) : null}
        />
      </View>
      <InboxMenu menu={menu} setMenu={setMenu} hasUnread={unread > 0} hasRead={hasRead} markAll={markAll}
        mark={(item) => change({ type: 'read', id: item.id, read: !item.read })}
        remove={(item) => { haptic.medium(); change({ type: 'delete', id: item.id }); }}
        clear={() => { haptic.medium(); change({ type: 'clearRead' }); }} />
    </View>
  );
}

function Loading() {
  return (
    <View accessibilityRole="progressbar" accessible accessibilityLabel="Loading notifications">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={styles.placeholder}>
          <Skeleton width={46} height={46} radius={23} />
          <View style={styles.lines}>
            <Skeleton width="35%" height={12} />
            <Skeleton width={i % 2 ? '72%' : '92%'} height={16} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  column: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 600 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingBottom: spacing.base },
  title: { flex: 1, fontFamily: type.weight.extrabold, fontSize: 26, letterSpacing: -0.8 },
  circle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  tabs: { flexDirection: 'row', padding: 3, borderWidth: 1, borderRadius: radii.pill },
  tab: { flex: 1, minHeight: 44, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },
  label: { flexShrink: 1, fontFamily: type.weight.semibold, fontSize: 14 },
  count: { minWidth: 20, paddingHorizontal: 5, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: type.weight.bold, fontSize: 12 },
  list: { flex: 1 },
  section: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xs, minHeight: 52, paddingVertical: 4 },
  heading: { fontFamily: type.weight.bold, fontSize: 18, letterSpacing: -0.4 },
  readAll: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44 },
  small: { fontFamily: type.weight.semibold, fontSize: 13, textAlign: 'center' },
  pressed: { opacity: 0.7 },
  retry: { alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  placeholder: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, padding: spacing.base, marginTop: spacing.md },
  lines: { flex: 1, gap: spacing.sm },
});
