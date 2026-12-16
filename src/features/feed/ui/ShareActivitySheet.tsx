import { useRouter } from 'expo-router';
import { ChevronRight, Clock3, Dumbbell } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { Button } from '@/src/components/ui/Button';
import { ContentSkeleton } from '@/src/components/ui/ContentSkeleton';
import { ActivityTypeIcon } from '@/src/features/roam/components/ActivityTypeIcon';
import { uuidV4 } from '@/src/features/roam/recordingStore';
import { useRoamActivities } from '@/src/features/roam/useRoamActivities';
import { useWorkoutHistory } from '@/src/features/workouts/hooks';
import { Sheet } from '@/src/features/workouts/ui/Sheet';
import { useToast } from '@/src/features/workouts/ui/Toast';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { cacheKeys, cacheSet } from '@/src/lib/cache';
import { haptic } from '@/src/lib/haptics';
import { useAuth } from '@/src/providers/AuthProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { postAge, postErrorMessage, shareables, type PostDraft, type Shareable } from '../model';
import { pendingPostChanges, publishPost } from '../queue';
import { PostFields } from './EditPostForm';

/** Share from the feed: pick a recent workout or Roam, add a few words, post. One sheet, two steps. */
export function ShareActivitySheet({ visible, posts, onClose, onShared }: {
  visible: boolean; posts: Post[]; onClose: () => void; onShared: () => void;
}) {
  const [picked, setPicked] = useState<Shareable | null>(null);
  const close = () => {
    onClose();
    setPicked(null);
  };
  return (
    <Sheet visible={visible} testID="share-activity" onClose={close}
      title={picked ? 'Share to your feed' : 'What do you want to share?'}
      subtitle={picked ? `${picked.title} · ${picked.facts} · ${postAge(picked.startedAt)}` : 'Your latest workouts and Roams'}>
      {/* Mounted only while open: the lists load when they're needed. */}
      {!visible ? null : picked ? <Write item={picked} onBack={() => setPicked(null)} onClose={close} onShared={onShared} />
        : <Pick posts={posts} onPick={setPicked} onClose={close} />}
    </Sheet>
  );
}

function Pick({ posts, onPick, onClose }: { posts: Post[]; onPick: (s: Shareable) => void; onClose: () => void }) {
  const c = useThemeColors();
  const router = useRouter();
  const { user } = useAuth();
  const history = useWorkoutHistory();
  const roams = useRoamActivities(user?.id);
  // Shared while offline and not sent yet: not up for sharing a second time.
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let alive = true;
    pendingPostChanges().then((p) => { if (alive) setWaiting(new Set(p.posts.keys())); });
    return () => { alive = false; };
  }, []);
  const items = shareables(history.data ?? [], roams.data?.data ?? [], posts, waiting);
  if (!items.length) {
    if (history.loading || roams.loading) return <ContentSkeleton variant="list" label="Loading your workouts and Roams" />;
    // Couldn't look isn't the same as nothing there.
    const unknown = (!history.data && history.failed) || (!roams.data && roams.error);
    return unknown
      ? <IllustratedEmpty art="start" title="Couldn’t load your activities" detail="Check your connection, then try again."
          action="Try again" onAction={() => { history.refresh(); roams.refresh(); }} />
      : <IllustratedEmpty art="feedNothingYet" title="Nothing to share yet" detail="Finish a workout or a Roam, then share it with your friends." />;
  }
  return (
    <View>
      {items.map((it, i) => (
        <Pressable key={`${it.kind}-${it.id}`} testID={`share-pick-${it.id}`} accessibilityRole="button"
          accessibilityLabel={`${it.title}, ${it.facts}, ${postAge(it.startedAt)}${it.postId ? ', already posted' : it.queued ? ', waiting to send' : ''}`}
          disabled={it.queued}
          onPress={() => {
            if (!it.postId) return onPick(it);
            onClose();
            router.push(`/post/${it.postId}`);
          }}
          style={({ pressed }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }, pressed && styles.pressed]}>
          <View style={[styles.icon, { backgroundColor: c.accentSoft }]}>
            {it.activityType ? <ActivityTypeIcon type={it.activityType} size={20} color={c.accent} /> : <Dumbbell size={20} color={c.accent} />}
          </View>
          <View style={styles.text}>
            <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>{it.title}</Text>
            <Text style={[styles.meta, { color: c.mutedText }]} numberOfLines={1}>{it.facts} · {postAge(it.startedAt)}</Text>
          </View>
          {it.postId ? <Text style={[styles.meta, { color: c.mutedText }]}>Posted</Text>
            : it.queued ? <View style={styles.waiting}><Clock3 size={14} color={c.mutedText} /><Text style={[styles.meta, { color: c.mutedText }]}>Waiting to send</Text></View>
              : <ChevronRight size={20} color={c.mutedText} />}
        </Pressable>
      ))}
    </View>
  );
}

function Write({ item, onBack, onClose, onShared }: { item: Shareable; onBack: () => void; onClose: () => void; onShared: () => void }) {
  const c = useThemeColors();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const [draft, setDraft] = useState<PostDraft>({ title: item.title, caption: '', visibility: 'friends', showMap: false });
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const post = async () => {
    if (!user || posting) return;
    setPosting(true);
    setError(null);
    try {
      const res = await publishPost({
        user_id: user.id, client_post_id: uuidV4(), kind: item.kind, source_id: item.id,
        title: draft.title.trim(), caption: draft.caption.trim(), visibility: draft.visibility, show_map: draft.showMap,
      });
      // So the workout's or Roam's own page shows "View post" too.
      if (res.status !== 'queued') cacheSet(cacheKeys.postForSource(user.id, item.id), res.post.id, 0).catch(() => undefined);
      onClose();
      if (res.status === 'exists') {
        router.push(`/post/${res.post.id}`);
        return;
      }
      haptic.success();
      if (res.status === 'posted') onShared();
      toast(res.status === 'queued' ? 'Saved on your phone. It goes out as soon as it can be sent.'
        : draft.visibility === 'only_me' ? 'Saved. Only you can see it.' : 'Shared with your friends', 'success');
    } catch (e) {
      setError(postErrorMessage(e));
      setPosting(false);
    }
  };

  return (
    <View style={styles.write}>
      <PostFields testID="share" draft={draft} onChange={setDraft} isRoam={item.kind === 'roam'} />
      {error ? <Text style={[styles.meta, { color: c.destructive }]}>{error}</Text> : null}
      <Button testID="share-post" title={draft.visibility === 'only_me' ? 'Save post' : 'Post'} onPress={post} loading={posting} />
      <Button testID="share-back" title="Pick something else" variant="secondary" onPress={onBack} disabled={posting} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm },
  pressed: { opacity: 0.7 },
  icon: { width: 44, height: 44, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: type.weight.semibold, fontSize: 16 },
  meta: { fontFamily: type.weight.regular, fontSize: 13 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  write: { gap: spacing.md },
});
