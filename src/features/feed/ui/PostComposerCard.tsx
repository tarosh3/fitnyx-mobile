import { useRouter } from 'expo-router';
import { ArrowRight, Clock3, Megaphone } from 'lucide-react-native';
import React, { type RefObject, useState } from 'react';
import { Pressable, type ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/src/features/workouts/ui/Chrome';
import { uuidV4 } from '@/src/features/roam/recordingStore';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { PostKind } from '@/src/lib/api/posts';
import { useAuth } from '@/src/providers/AuthProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { usePostForSource } from '../data';
import { useSocialFeed } from '../flag';
import { postErrorMessage, smartTitle } from '../model';
import { publishPost } from '../queue';
import { PostFields, type PostDraft } from './EditPostForm';

/**
 * "Post to your feed" under a finished Roam or workout. Nothing is posted
 * until the user taps Post; offline (or a Roam still uploading) it waits in
 * the queue and goes out on reconnect.
 */
export function PostComposerCard({ kind, sourceId, baseTitle, prCount = 0, scrollRef }: {
  kind: PostKind; sourceId: string; baseTitle: string; prCount?: number;
  /** The page's scroll view: keeps the field being typed in above the keyboard. */
  scrollRef?: RefObject<ScrollView | null>;
}) {
  const on = useSocialFeed();
  if (!on || !sourceId) return null;
  return <Composer kind={kind} sourceId={sourceId} baseTitle={baseTitle} prCount={prCount} scrollRef={scrollRef} />;
}

function Composer({ kind, sourceId, baseTitle, prCount, scrollRef }: {
  kind: PostKind; sourceId: string; baseTitle: string; prCount: number; scrollRef?: RefObject<ScrollView | null>;
}) {
  const c = useThemeColors();
  const router = useRouter();
  const { user } = useAuth();
  const { postId, setPostId, queued, setQueued } = usePostForSource(sourceId);
  const [open, setOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<PostDraft>(() => ({ title: smartTitle(baseTitle, prCount), caption: '', visibility: 'friends', showMap: false }));

  const post = async () => {
    if (!user || posting) return;
    setPosting(true);
    setError(null);
    try {
      const res = await publishPost({
        user_id: user.id, client_post_id: uuidV4(), kind, source_id: sourceId,
        title: draft.title.trim(), caption: draft.caption.trim(), visibility: draft.visibility, show_map: draft.showMap,
      });
      if (res.status === 'queued') setQueued(true);
      else setPostId(res.post.id);
    } catch (e) {
      setError(postErrorMessage(e));
    } finally {
      setPosting(false);
    }
  };

  if (postId) {
    return (
      <Pressable testID="post-composer-done" onPress={() => router.push(`/post/${postId}`)} accessibilityRole="button"
        style={[styles.card, styles.row, { backgroundColor: c.card }]}>
        <Megaphone size={20} color={c.accent} />
        <Text style={[styles.title, styles.flex, { color: c.text }]}>Posted to your feed</Text>
        <Text style={[styles.link, { color: c.accent }]}>View post</Text>
        <ArrowRight size={16} color={c.accent} />
      </Pressable>
    );
  }
  if (queued) {
    return (
      <View testID="post-composer-queued" style={[styles.card, styles.row, { backgroundColor: c.card }]}>
        <Clock3 size={20} color={c.mutedText} />
        <Text style={[styles.text, styles.flex, { color: c.text }]}>Saved on your phone. It goes to your feed as soon as it can be sent.</Text>
      </View>
    );
  }
  if (!open) {
    return (
      <Pressable testID="post-composer-open" onPress={() => setOpen(true)} accessibilityRole="button"
        style={[styles.card, styles.row, { backgroundColor: c.card }]}>
        <Megaphone size={20} color={c.accent} />
        <View style={styles.flex}>
          <Text style={[styles.title, { color: c.text }]}>Post to your feed</Text>
          <Text style={[styles.text, { color: c.mutedText }]}>Friends can give Props and comment.</Text>
        </View>
        <ArrowRight size={18} color={c.accent} />
      </Pressable>
    );
  }
  return (
    <View testID="post-composer" style={[styles.card, { backgroundColor: c.card }]}>
      <Text style={[styles.title, { color: c.text }]}>Post to your feed</Text>
      <PostFields testID="post-composer" draft={draft} onChange={setDraft} isRoam={kind === 'roam'} scrollRef={scrollRef} />
      {error ? <Text style={[styles.text, { color: c.destructive }]}>{error}</Text> : null}
      <View style={styles.row}>
        <Button title="Cancel" variant="quiet" onPress={() => setOpen(false)} style={styles.noGrow} />
        <Button testID="post-composer-post" title={draft.visibility === 'only_me' ? 'Save post' : 'Post'} onPress={post} loading={posting} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii['2xl'], padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  noGrow: { flexGrow: 0 },
  title: { fontFamily: type.weight.semibold, fontSize: 17 },
  text: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20 },
  link: { fontFamily: type.weight.semibold, fontSize: 14 },
});
