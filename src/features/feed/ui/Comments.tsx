import { Clock3, Send } from 'lucide-react-native';
import React, { forwardRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/src/components/ui/Avatar';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { PostComment } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { displayName, MAX_COMMENT, postAge, QUICK_REPLIES } from '../model';

/** One comment; long press opens its menu (delete / report). `queued` = waiting for a connection, `sending` = on its way. */
export function CommentRow({ comment, mine, queued, sending, onLongPress }: {
  comment: PostComment; mine: boolean; queued: boolean; sending: boolean; onLongPress: () => void;
}) {
  const c = useThemeColors();
  return (
    <Pressable testID={`comment-${comment.id}`} onLongPress={onLongPress} disabled={sending} delayLongPress={350} style={[styles.row, sending && styles.sending]}
      accessibilityHint="Long press for options" accessibilityActions={[{ name: 'longpress', label: 'Options' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && onLongPress()}>
      <Avatar uri={comment.author.avatar_url || null} name={comment.author.name || comment.author.username} size={32} />
      <View style={[styles.body, { backgroundColor: mine ? c.accentSoft : c.card }]}>
        <View style={styles.meta}>
          <Text style={[styles.who, { color: c.text }]} numberOfLines={1}>{mine ? 'You' : displayName(comment.author)}</Text>
          {queued ? <Clock3 size={12} color={c.mutedText} accessibilityLabel="Sends when you’re online" />
            : <Text style={[styles.when, { color: c.mutedText }]}>{postAge(comment.created_at)}</Text>}
        </View>
        <Text style={[styles.text, { color: c.text }]}>{comment.body}</Text>
      </View>
    </Pressable>
  );
}

/** One tap sends a short cheer. */
export function QuickReplies({ onPick }: { onPick: (text: string) => void }) {
  const c = useThemeColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
      {QUICK_REPLIES.map((q) => (
        <Pressable key={q} testID={`quick-reply-${q}`} onPress={() => onPick(q)} accessibilityRole="button"
          accessibilityLabel={`Send ${q}`} style={({ pressed }) => [styles.chip, { backgroundColor: c.accentSoft }, pressed && styles.sending]}>
          <Text style={[styles.chipText, { color: c.accent }]}>{q}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** The text box pinned under the post. */
export const CommentComposer = forwardRef<TextInput, { value: string; onChange: (v: string) => void; onSend: () => void }>(
  ({ value, onChange, onSend }, ref) => {
    const c = useThemeColors();
    const can = value.trim().length > 0;
    return (
      <View style={styles.composer}>
        <TextInput ref={ref} testID="comment-input" value={value} onChangeText={onChange} maxLength={MAX_COMMENT} multiline
          placeholder="Add a comment" placeholderTextColor={c.mutedText} accessibilityLabel="Add a comment"
          style={[styles.input, { color: c.text, backgroundColor: c.card, borderColor: c.border }]} />
        <Pressable testID="comment-send" onPress={onSend} disabled={!can} accessibilityRole="button" accessibilityLabel="Send comment"
          accessibilityState={{ disabled: !can }} style={[styles.send, { backgroundColor: can ? c.primary : c.card }]}>
          <Send size={18} color={can ? c.primaryText : c.mutedText} />
        </Pressable>
      </View>
    );
  },
);
CommentComposer.displayName = 'CommentComposer';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  sending: { opacity: 0.6 },
  body: { flexShrink: 1, gap: 2, borderRadius: radii.lg, borderTopLeftRadius: 4, paddingHorizontal: spacing.md, paddingVertical: 10 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  who: { fontFamily: type.weight.semibold, fontSize: 14, flexShrink: 1 },
  when: { fontFamily: type.weight.regular, fontSize: 12 },
  text: { fontFamily: type.weight.regular, fontSize: 15, lineHeight: 21 },
  chips: { gap: spacing.sm, paddingVertical: spacing.xs },
  chip: { borderRadius: radii.pill, paddingHorizontal: spacing.md, minHeight: 36, justifyContent: 'center' },
  chipText: { fontFamily: type.weight.semibold, fontSize: 14 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: { flex: 1, borderWidth: 1, borderRadius: 24, paddingHorizontal: spacing.base, paddingTop: 12, paddingBottom: 12, minHeight: 48, maxHeight: 120, fontFamily: type.weight.regular, fontSize: 15 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
