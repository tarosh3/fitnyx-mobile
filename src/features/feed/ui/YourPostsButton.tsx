import { useRouter } from 'expo-router';
import { Newspaper } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, spacing, type } from '@/src/styles/tokens';
import { useSocialFeed } from '../flag';

/** The profile's way to your own posts (`/feed?user_id=me`), while the feed is on. */
export function YourPostsButton() {
  const c = useThemeColors();
  const router = useRouter();
  if (!useSocialFeed()) return null;
  return (
    <Pressable testID="open-your-posts" onPress={() => router.push('/feed?user_id=me')} accessibilityRole="button"
      style={[styles.button, { backgroundColor: c.card, borderColor: c.border }]}>
      <Newspaper size={17} color={c.text} strokeWidth={2} />
      <Text style={[styles.text, { color: c.text }]}>Your posts</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 46, borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
  text: { fontFamily: type.weight.bold, fontSize: 14 },
});
