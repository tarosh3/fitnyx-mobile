import React from 'react';
import { Users } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { FeedAvatar } from './FeedAvatar';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post, PostAuthor } from '@/src/lib/api/posts';
import { propsFaces } from '../live';
import { displayName, propsLine } from '../model';

const SIZE = 27;

/** Keep the action row the same height when the first person gives props. */
export function PropsFaces({ post, me, onPress }: { post: Post; me: PostAuthor | null; onPress: () => void }) {
  const c = useThemeColors();
  if (post.props_count <= 0) return null;
  const faces = propsFaces(post, me);
  const names = faces.map((a) => (a.id === me?.id ? 'You' : displayName(a).split(' ')[0]));
  return (
    <Pressable testID={`post-givers-${post.id}`} onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={propsLine(names, post.props_count)} accessibilityHint="Shows everyone" style={styles.row}>
      {faces.length ? (
        <View style={styles.faces}>
          {faces.map((a, i) => (
            <View key={a.id} style={[styles.ring, { backgroundColor: c.background, marginLeft: i ? -8 : 0, zIndex: faces.length - i }]}>
              <FeedAvatar author={a} size={SIZE} />
            </View>
          ))}
        </View>
      ) : <Users size={19} color={c.mutedText} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, minWidth: 44, justifyContent: 'flex-end', marginLeft: 'auto' },
  faces: { flexDirection: 'row' },
  ring: { padding: 2, borderRadius: SIZE },
});
