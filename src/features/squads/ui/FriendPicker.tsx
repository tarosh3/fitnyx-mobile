import { useRouter } from 'expo-router';
import { Check, Plus } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFriends } from '@/src/features/friends/data';
import { FriendRow } from '@/src/features/friends/ui/FriendRow';
import { Button } from '@/src/features/workouts/ui/Chrome';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { spacing, type } from '@/src/styles/tokens';

/** Friends to invite, up to `max`. `hidden` = already in the squad or invited. */
export function FriendPicker({ picked, onChange, max, hidden = [], onClose }: {
  picked: string[]; onChange: (ids: string[]) => void; max: number; hidden?: string[]; onClose: () => void;
}) {
  const c = useThemeColors();
  const router = useRouter();
  const { data, loading } = useFriends();
  const friends = (data?.friends ?? []).filter((f) => !hidden.includes(f.id));
  if (!friends.length) {
    if (loading) return <Text style={[styles.note, { color: c.mutedText }]}>Loading your friends…</Text>;
    return (
      <View style={styles.empty}>
        <Text style={[styles.note, { color: c.mutedText }]}>
          {data?.friends.length ? 'All your friends are in or invited.' : 'You have no friends on FitNyx yet. Add one, then invite them here.'}
        </Text>
        {/* The sheet closes first: a screen pushed under an open Modal stays hidden. */}
        <Button testID="squad-find-friends" title="Find friends" variant="secondary" onPress={() => { onClose(); router.push('/friends?tab=find' as never); }} />
      </View>
    );
  }
  return (
    <View>
      {friends.map((f) => {
        const on = picked.includes(f.id);
        const full = !on && picked.length >= max;
        return (
          <Pressable key={f.id} testID={`squad-pick-${f.id}`} disabled={full} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: full }}
            accessibilityLabel={f.name || f.username} onPress={() => onChange(on ? picked.filter((id) => id !== f.id) : [...picked, f.id])} style={full && styles.full}>
            <FriendRow user={f}>
              <View style={[styles.box, on ? { backgroundColor: c.primary, borderColor: c.primary } : { borderColor: c.border }]}>
                {on ? <Check size={16} color={c.primaryText} strokeWidth={3} /> : <Plus size={16} color={c.mutedText} />}
              </View>
            </FriendRow>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { gap: spacing.md },
  note: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20, paddingVertical: spacing.sm },
  box: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  full: { opacity: 0.4 },
});
