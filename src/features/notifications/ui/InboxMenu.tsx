import { CheckCheck, Mail, MailOpen, Trash2, type LucideIcon } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Sheet } from '@/src/features/workouts/ui/Sheet';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { AppNotification } from '@/src/lib/api/notifications';
import { radii, spacing, type } from '@/src/styles/tokens';
import { notificationText } from '../model';

export type Menu = 'manage' | 'confirmClear' | { item: AppNotification; confirm?: boolean };

export function InboxMenu({ menu, setMenu, markAll, mark, clear, remove, hasUnread, hasRead }: {
  menu: Menu | null; setMenu: (next: Menu | null) => void; markAll: () => void; mark: (item: AppNotification) => void;
  clear: () => void; remove: (item: AppNotification) => void; hasUnread: boolean; hasRead: boolean;
}) {
  const close = () => setMenu(null);
  // Stays mounted, so it slides away like every other sheet.
  if (!menu) return <Sheet visible={false} title="" onClose={close}>{null}</Sheet>;
  const item = typeof menu === 'object' ? menu.item : null;
  const confirm = typeof menu === 'object' && menu.confirm;
  const title = menu === 'confirmClear' ? 'Clear read notifications?' : confirm ? 'Delete notification?' : item ? 'Notification options' : 'Manage notifications';
  const subtitle = menu === 'confirmClear' ? 'This deletes all read notifications, including older ones. Unread notifications stay in your inbox.'
    : item ? notificationText(item) : undefined;
  return (
    <Sheet visible title={title} subtitle={subtitle} onClose={close} testID="inbox-menu">
      <View style={styles.actions}>
        {menu === 'confirmClear' ? (
          <Action danger Icon={Trash2} label="Delete all read notifications" onPress={() => { close(); clear(); }} />
        ) : item && confirm ? (
          <Action danger Icon={Trash2} label="Delete" onPress={() => { close(); remove(item); }} />
        ) : item ? (
          <>
            <Action Icon={item.read ? Mail : MailOpen} label={item.read ? 'Mark as unread' : 'Mark as read'} onPress={() => { close(); mark(item); }} />
            <Action danger Icon={Trash2} label="Delete notification" onPress={() => setMenu({ item, confirm: true })} />
          </>
        ) : (
          <>
            {hasUnread ? <Action Icon={CheckCheck} label="Mark all as read" onPress={() => { close(); markAll(); }} /> : null}
            {hasRead ? <Action danger Icon={Trash2} label="Clear read notifications" onPress={() => setMenu('confirmClear')} /> : null}
          </>
        )}
        <Action label="Cancel" onPress={close} />
      </View>
    </Sheet>
  );
}

function Action({ Icon, label, danger, onPress }: { Icon?: LucideIcon; label: string; danger?: boolean; onPress: () => void }) {
  const c = useThemeColors();
  const color = danger ? c.parts.cardio.fg : c.text;
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: danger ? c.parts.cardio.bg : c.surface, opacity: pressed ? 0.7 : 1 }]}>
      {Icon ? <Icon size={20} color={color} /> : null}
      <Text style={[styles.text, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  action: { minHeight: 52, padding: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radii.lg },
  text: { fontFamily: type.weight.semibold, fontSize: 15, flexShrink: 1 },
});
