import { Flag, Pencil, Trash2, VolumeX } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/src/components/ui/Button';
import { Sheet } from '@/src/features/workouts/ui/Sheet';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post, ReportReason, UpdatePostInput } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { displayName, postTitle } from '../model';
import { EditPostForm } from './EditPostForm';

type Step = 'menu' | 'edit' | 'delete' | 'mute' | 'report' | 'reported';

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam' },
  { value: 'abuse', label: 'Abuse or harassment' },
  { value: 'nudity', label: 'Nudity' },
  { value: 'other', label: 'Something else' },
];

/**
 * Everything ⋯ does on a post, each step inside this one sheet: your own post
 * = Edit / Delete; someone else's = Mute / Report. Feedback stays inline,
 * because toasts render under a Modal.
 */
export function PostMenu({ post, onClose, onEdit, onDelete, onMute, onReport }: {
  post: Post | null; onClose: () => void;
  onEdit: (post: Post, changes: UpdatePostInput) => Promise<boolean>;
  onDelete: (post: Post) => Promise<boolean>;
  onMute: (post: Post) => Promise<boolean>;
  onReport: (post: Post, reason: ReportReason) => Promise<boolean>;
}) {
  const c = useThemeColors();
  const [step, setStep] = useState<Step>('menu');
  const [busy, setBusy] = useState(false);
  // Toasts render under a Modal: say it here.
  const [error, setError] = useState(false);
  useEffect(() => {
    setStep('menu');
    setError(false);
  }, [post?.id]);
  if (!post) return <Sheet visible={false} title="" onClose={onClose}>{null}</Sheet>;

  const run = async (fn: () => Promise<boolean>, after: 'close' | Step) => {
    setBusy(true);
    setError(false);
    const ok = await fn();
    setBusy(false);
    setError(!ok);
    if (!ok) return;
    if (after === 'close') onClose();
    else setStep(after);
  };
  const who = displayName(post.author);
  const items = post.mine
    ? [
      { step: 'edit' as const, label: 'Edit post', Icon: Pencil, color: c.text },
      { step: 'delete' as const, label: 'Delete post', Icon: Trash2, color: c.destructive },
    ]
    : [
      { step: 'mute' as const, label: `Mute ${who}`, Icon: VolumeX, color: c.text },
      { step: 'report' as const, label: 'Report post', Icon: Flag, color: c.destructive },
    ];

  return (
    <Sheet visible title={step === 'edit' ? 'Edit post' : postTitle(post)} onClose={onClose} testID="post-menu">
      {error ? <Text testID="post-menu-error" style={[styles.error, { color: c.destructive }]}>Couldn’t do that. Check your connection and try again.</Text> : null}
      {step === 'menu' ? (
        <View style={styles.list}>
          {items.map(({ step: s, label, Icon, color }) => (
            <Pressable key={s} testID={`post-menu-${s}`} accessibilityRole="button" onPress={() => setStep(s)} style={[styles.item, { backgroundColor: c.card }]}>
              <Icon size={20} color={color} />
              <Text style={[styles.label, { color }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {step === 'edit' ? (
        <EditPostForm isRoam={post.kind === 'roam'} onCancel={() => setStep('menu')} onSave={async (changes) => {
          setError(false);
          const ok = await onEdit(post, changes);
          setError(!ok);
          // Saved: close the sheet (the form's own onCancel would only go back to the menu).
          if (ok) onClose();
          return ok;
        }}
          initial={{ title: post.title ?? postTitle(post), caption: post.caption, visibility: post.visibility, showMap: post.show_map }} />
      ) : null}

      {step === 'delete' ? (
        <Confirm title="Delete this post?" text={`Props and comments go with it. Your ${post.kind === 'roam' ? 'Roam' : 'workout'} stays saved.`}
          button="Delete" busy={busy} onYes={() => run(() => onDelete(post), 'close')} onNo={() => setStep('menu')} />
      ) : null}

      {step === 'mute' ? (
        <Confirm title={`Mute ${who}?`} text="Their posts leave your feed. You stay friends, and they aren’t told. Unmute from their menu on Friends."
          button="Mute" busy={busy} onYes={() => run(() => onMute(post), 'close')} onNo={() => setStep('menu')} />
      ) : null}

      {step === 'report' ? (
        <View style={styles.list}>
          <Text style={[styles.confirmText, { color: c.mutedText }]}>Why are you reporting this? {who} isn’t told who reported it.</Text>
          {REASONS.map((r) => (
            <Pressable key={r.value} testID={`post-report-${r.value}`} accessibilityRole="button" disabled={busy}
              onPress={() => run(() => onReport(post, r.value), 'reported')} style={[styles.item, { backgroundColor: c.card }]}>
              <Text style={[styles.label, { color: c.text }]}>{r.label}</Text>
            </Pressable>
          ))}
          <Button title="Cancel" variant="secondary" onPress={() => setStep('menu')} />
        </View>
      ) : null}

      {step === 'reported' ? (
        <View style={styles.list}>
          <Text style={[styles.confirmTitle, { color: c.text }]}>Thanks for telling us</Text>
          <Text style={[styles.confirmText, { color: c.mutedText }]}>We’ll take a look. This post is hidden from your feed.</Text>
          <Button testID="post-report-done" title="Done" onPress={onClose} />
        </View>
      ) : null}
    </Sheet>
  );
}

function Confirm({ title, text, button, busy, onYes, onNo }: { title: string; text: string; button: string; busy: boolean; onYes: () => void; onNo: () => void }) {
  const c = useThemeColors();
  return (
    <View style={styles.list}>
      <Text style={[styles.confirmTitle, { color: c.text }]}>{title}</Text>
      <Text style={[styles.confirmText, { color: c.mutedText }]}>{text}</Text>
      <Button testID="post-menu-confirm" title={button} variant="danger" loading={busy} onPress={onYes} />
      <Button title="Cancel" variant="secondary" onPress={onNo} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.base, borderRadius: radii.md },
  label: { fontFamily: type.weight.semibold, fontSize: 15 },
  error: { fontFamily: type.weight.medium, fontSize: 14, marginBottom: spacing.sm },
  confirmTitle: { fontFamily: type.weight.bold, fontSize: 17 },
  confirmText: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20, marginBottom: spacing.sm },
});
