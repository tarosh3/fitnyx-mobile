import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { useRouter } from 'expo-router';
import { ChevronRight, MoreHorizontal, UsersRound } from 'lucide-react-native';
import React, { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Empty } from '@/src/features/progress/ui/bits';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { FriendUser } from '@/src/lib/api/friends';
import { useFeatureFlag } from '@/src/features/appConfig/store';
import { radii, spacing, type } from '@/src/styles/tokens';
import { Input } from '@/src/components/ui/Input';
import { friendsMatching } from '../model';
import { FriendRow } from './FriendRow';

/** The user's friends; ⋯ opens remove / block. */
export function FriendsTab({ friends, loading, onMenu, onFind, onBlocked, onRefresh }: {
  friends: FriendUser[]; loading: boolean;
  onMenu: (user: FriendUser) => void; onFind: () => void; onBlocked: () => void;
  onRefresh: () => Promise<void>;
}) {
  const c = useThemeColors();
  const router = useRouter();
  const squads = useFeatureFlag('squads', true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const refresh = async () => {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  };

  return (
    <FlatList
      data={friendsMatching(friends, query)}
      keyboardShouldPersistTaps="handled"
      keyExtractor={(u) => u.id}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.accent} />}
      renderItem={({ item }) => (
        <FriendRow user={item} onOpen={() => router.push(`/feed?user_id=${item.id}` as never)}>
          <Pressable onPress={() => onMenu(item)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`More for @${item.username}`}
            style={styles.more}>
            <MoreHorizontal size={20} color={c.mutedText} />
          </Pressable>
        </FriendRow>
      )}
      ListHeaderComponent={<>
        {friends.length > 7 ? (
          <Input testID="friends-filter" containerStyle={styles.filter} value={query} onChangeText={setQuery} placeholder="Find a friend by name" autoCorrect={false}
            autoComplete="off" maxLength={40} accessibilityLabel="Find a friend by name or username" />
        ) : null}
        {squads && friends.length && !query ? (
        <Pressable testID="friends-squad" onPress={() => router.push('/squads' as never)} accessibilityRole="button"
          style={({ pressed }) => [styles.squad, { backgroundColor: c.accentSoft }, pressed && styles.pressed]}>
          <UsersRound size={20} color={c.accent} />
          <View style={styles.squadText}>
            <Text style={[styles.squadTitle, { color: c.text }]}>Squad</Text>
            <Text style={[styles.squadSub, { color: c.mutedText }]}>One weekly goal. Everyone does their part.</Text>
          </View>
          <ChevronRight size={20} color={c.mutedText} />
        </Pressable>
        ) : null}
      </>}
      ListEmptyComponent={loading ? null : query ? <Empty text={`No friend matches “${query.trim()}”.`} /> : (
        <IllustratedEmpty art="community" title="Better together" detail="No friends yet. Find people by their username." action="Find friends" onAction={onFind} />
      )}
      ListFooterComponent={(
        <Pressable onPress={onBlocked} accessibilityRole="button" style={styles.blocked}>
          <Text style={[styles.blockedText, { color: c.mutedText }]}>Blocked accounts</Text>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.xl },
  filter: { marginBottom: spacing.md },
  squad: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.base, borderRadius: radii.lg, marginBottom: spacing.sm },
  pressed: { opacity: 0.85 },
  squadText: { flex: 1, gap: 2 },
  squadTitle: { fontFamily: type.weight.semibold, fontSize: 15 },
  squadSub: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 18 },
  more: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  blocked: { alignSelf: 'center', paddingVertical: spacing.lg, paddingHorizontal: spacing.base },
  blockedText: { fontFamily: type.weight.semibold, fontSize: 13 },
});
