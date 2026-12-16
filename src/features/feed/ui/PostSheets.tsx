import { Flag, Trash2 } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/ui/Avatar';
import { Button } from '@/src/components/ui/Button';
import { Sheet } from '@/src/features/workouts/ui/Sheet';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { FriendUser } from '@/src/lib/api/friends';
import { getPostProps, type PostComment } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { displayName } from '../model';

/** Who gave props (only friends and you are named by the server). */
export function PropsSheet({ postId, onClose }: { postId: string | null; onClose: () => void }) {
  const c = useThemeColors();
  const [users, setUsers] = useState<FriendUser[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!postId) return;
    let alive = true;
    setFailed(false);
    setUsers(null); // never the last post's people
    getPostProps(postId).then((u) => alive && setUsers(u)).catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [postId]);
  return (
    <Sheet visible={!!postId} title="Props" onClose={onClose} testID="props-sheet">
      {failed ? <Text style={[styles.text, { color: c.mutedText }]}>Couldn’t load. Check your connection.</Text>
        : !users ? <ActivityIndicator color={c.accent} />
          : users.length === 0 ? <Text style={[styles.text, { color: c.mutedText }]}>No props yet.</Text>
            : (
              <View style={styles.list}>
                {users.map((u) => (
                  <View key={u.id} style={styles.user}>
                    <Avatar uri={u.avatar_url || null} name={u.name || u.username} size={36} />
                    <View style={styles.names}>
                      <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{displayName(u)}</Text>
                      {u.name ? <Text style={[styles.text, { color: c.mutedText }]}>@{u.username}</Text> : null}
                    </View>
                  </View>
                ))}
              </View>
            )}
    </Sheet>
  );
}

/** Delete (your comment, or any comment on your post) / report (someone else's), confirmed in the sheet. */
export function CommentMenu({ comment, canDelete, canReport, onClose, onDelete, onReport }: {
  comment: PostComment | null; canDelete: boolean; canReport: boolean; onClose: () => void;
  onDelete: (c: PostComment) => Promise<boolean>; onReport: (c: PostComment) => Promise<boolean>;
}) {
  const c = useThemeColors();
  const [step, setStep] = useState<'menu' | 'delete' | 'reported'>('menu');
  const [busy, setBusy] = useState(false);
  // Toasts render under a Modal: say it here.
  const [error, setError] = useState(false);
  useEffect(() => {
    setStep('menu');
    setError(false);
  }, [comment?.id]);
  const run = async (fn: () => Promise<boolean>, next: 'close' | 'reported') => {
    if (!comment) return;
    setBusy(true);
    setError(false);
    const ok = await fn();
    setBusy(false);
    setError(!ok);
    if (ok) (next === 'close' ? onClose() : setStep(next));
  };
  return (
    <Sheet visible={!!comment} title="Comment" onClose={onClose} testID="comment-menu">
      {error ? <Text style={[styles.text, styles.error, { color: c.destructive }]}>Couldn’t do that. Check your connection and try again.</Text> : null}
      {step === 'menu' ? (
        <View style={styles.list}>
          {canDelete ? (
            <Pressable testID="comment-menu-delete" accessibilityRole="button" onPress={() => setStep('delete')} style={[styles.item, { backgroundColor: c.card }]}>
              <Trash2 size={20} color={c.destructive} />
              <Text style={[styles.label, { color: c.destructive }]}>Delete comment</Text>
            </Pressable>
          ) : null}
          {canReport ? (
            <Pressable testID="comment-menu-report" accessibilityRole="button" disabled={busy}
              onPress={() => comment && run(() => onReport(comment), 'reported')} style={[styles.item, { backgroundColor: c.card }]}>
              <Flag size={20} color={c.text} />
              <Text style={[styles.label, { color: c.text }]}>Report comment</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {step === 'delete' ? (
        <View style={styles.list}>
          <Text style={[styles.title, { color: c.text }]}>Delete this comment?</Text>
          <Button testID="comment-menu-confirm" title="Delete" variant="danger" loading={busy} onPress={() => comment && run(() => onDelete(comment), 'close')} />
          <Button title="Cancel" variant="secondary" onPress={() => setStep('menu')} />
        </View>
      ) : null}
      {step === 'reported' ? (
        <View style={styles.list}>
          <Text style={[styles.title, { color: c.text }]}>Thanks for telling us</Text>
          <Text style={[styles.text, { color: c.mutedText }]}>We’ll take a look.</Text>
          <Button title="Done" onPress={onClose} />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  user: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  names: { flex: 1 },
  name: { fontFamily: type.weight.semibold, fontSize: 15 },
  text: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20 },
  title: { fontFamily: type.weight.bold, fontSize: 17, marginBottom: spacing.sm },
  error: { marginBottom: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.base, borderRadius: radii.md },
  label: { fontFamily: type.weight.semibold, fontSize: 15 },
});
