import { ArrowUpRight, Bell, Flame, Gift, MessageCircle, MoreHorizontal, Sparkles, Target, Trash2, Trophy, UserCheck, UserPlus, Users, Zap } from 'lucide-react-native';
import React, { memo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useReducedMotion } from 'react-native-reanimated';

import { Avatar } from '@/src/components/ui/Avatar';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { AppNotification } from '@/src/lib/api/notifications';
import { radii, spacing, type } from '@/src/styles/tokens';
import { notificationText, sinceLabel, who } from '../model';

function appearance(kind: AppNotification['kind'], c: ReturnType<typeof useThemeColors>) {
  const friend = { fg: c.accent, bg: c.accentSoft };
  const arena = c.parts.shoulders;
  const squad = c.parts.legs;
  switch (kind) {
    case 'friend_request': return { Icon: UserPlus, label: 'Friend request', tone: friend, action: 'Review request' };
    case 'friend_accepted': return { Icon: UserCheck, label: 'New friend', tone: friend };
    case 'post_props': return { Icon: Flame, label: 'Props', tone: c.parts.arms };
    case 'post_comment': return { Icon: MessageCircle, label: 'Comment', tone: c.parts.back };
    case 'overtaken': return { Icon: Trophy, label: 'Arena', tone: arena, action: 'View standings' };
    case 'referral_joined': return { Icon: Gift, label: 'Referral', tone: friend };
    case 'referral_qualified': return { Icon: Sparkles, label: 'Spark earned', tone: arena };
    case 'squad_invite': return { Icon: Users, label: 'Squad invite', tone: squad, action: 'View invite' };
    case 'squad_joined': return { Icon: Users, label: 'New teammate', tone: squad };
    case 'squad_nudge': return { Icon: Zap, label: 'Squad nudge', tone: squad };
    case 'squad_hit': return { Icon: Target, label: 'Squad goal', tone: arena };
    default: return { Icon: Bell, label: 'FitNyx', tone: friend };
  }
}

type Props = {
  item: AppNotification;
  now: Date;
  open: (item: AppNotification) => void;
  options: (item: AppNotification) => void;
  remove: (item: AppNotification) => void;
  onReveal: (row: SwipeableMethods | null) => void;
};

export const NotificationRow = memo(function NotificationRow({ item, now, open, options, remove, onReveal }: Props) {
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const ref = useRef<SwipeableMethods>(null);
  const { Icon, label, tone, action } = appearance(item.kind, c);
  const text = notificationText(item);
  const name = who(item);
  const time = sinceLabel(item.created_at, now);
  const surface = item.read ? c.background : c.card;

  const body = (
    <View style={[styles.row, { backgroundColor: surface, borderColor: item.read ? 'transparent' : c.border }]}>
      <Pressable testID={`notice-${item.id}`} onPress={() => open(item)} onLongPress={() => options(item)}
        accessibilityRole="button" accessibilityLabel={`${item.read ? '' : 'Unread, '}${label}, ${text}, ${time}`}
        accessibilityHint={action} style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <View style={styles.avatar}>
          <Avatar uri={item.actor.avatar_url || null} name={item.actor.name || item.actor.username} size={46} bg={tone.bg} fg={tone.fg} />
          <View style={[styles.badge, { borderColor: surface, backgroundColor: tone.fg }]}>
            <Icon size={13} color={tone.bg} strokeWidth={2.6} />
          </View>
        </View>
        <View style={styles.copy}>
          <View style={styles.meta}>
            {!item.read ? <View style={[styles.dot, { backgroundColor: c.accent }]} /> : null}
            <Text style={[styles.category, { color: item.read ? c.mutedText : tone.fg }]}>{label}</Text>
            <Text style={[styles.time, { color: c.mutedText }]}>{time}</Text>
          </View>
          <Text style={[styles.body, { color: c.text }]}>
            {text.startsWith(name) ? <><Text style={styles.name}>{name}</Text>{text.slice(name.length)}</> : text}
          </Text>
          {action ? (
            <View style={[styles.link, { backgroundColor: tone.bg }]}>
              <Text style={[styles.action, { color: tone.fg }]}>{action}</Text>
              <ArrowUpRight size={15} color={tone.fg} strokeWidth={2.3} />
            </View>
          ) : null}
        </View>
      </Pressable>
      <Pressable testID={`notice-menu-${item.id}`} accessibilityLabel={`Options for ${text}`} accessibilityRole="button"
        style={({ pressed }) => [styles.menu, pressed && styles.pressed]} onPress={() => options(item)}>
        <MoreHorizontal size={21} color={c.mutedText} />
      </Pressable>
    </View>
  );

  return (
    <View style={styles.wrap}>
      {reduced ? body : (
        <Swipeable ref={ref} overshootRight={false} rightThreshold={38} dragOffsetFromRightEdge={18}
          onSwipeableWillOpen={() => onReveal(ref.current)}
          renderRightActions={() => (
            <Pressable accessibilityRole="button" accessibilityLabel="Delete notification" testID={`notice-swipe-delete-${item.id}`}
              onPress={() => { ref.current?.close(); remove(item); }}
              style={({ pressed }) => [styles.remove, { backgroundColor: c.parts.cardio.bg }, pressed && styles.pressed]}>
              <Trash2 size={21} color={c.parts.cardio.fg} />
              <Text style={[styles.action, { color: c.parts.cardio.fg }]}>Delete</Text>
            </Pressable>
          )}>
          {body}
        </Swipeable>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.sm, borderRadius: radii.xl, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: radii.xl, borderWidth: 1 },
  main: { flex: 1, flexDirection: 'row', gap: 14, paddingLeft: spacing.md, paddingVertical: 14 },
  avatar: { width: 46, height: 46, marginTop: 2 },
  badge: { position: 'absolute', bottom: -4, right: -4, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 5 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  category: { fontFamily: type.weight.bold, fontSize: 13 },
  time: { fontFamily: type.weight.medium, fontSize: 12, marginLeft: 'auto' },
  dot: { height: 7, width: 7, borderRadius: 4 },
  body: { fontFamily: type.weight.regular, fontSize: 15, lineHeight: 21 },
  name: { fontFamily: type.weight.bold },
  link: { marginTop: 5, alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.md, minHeight: 35, paddingVertical: 6, borderRadius: radii.md },
  action: { flexShrink: 1, fontFamily: type.weight.semibold, fontSize: 13 },
  menu: { width: 44, height: 44, marginTop: 2, alignItems: 'center', justifyContent: 'center' },
  remove: { minWidth: 84, marginLeft: spacing.sm, padding: spacing.sm, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, borderRadius: radii.lg },
  pressed: { opacity: 0.65 },
});
