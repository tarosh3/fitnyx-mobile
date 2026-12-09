import React, { type RefObject, useRef, useState } from 'react';
import { type ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Button } from '@/src/components/ui/Button';
import { ToggleGroup } from '@/src/features/arena/ui/ToggleGroup';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { PostVisibility, UpdatePostInput } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { revealAboveKeyboard } from '../keyboard';
import { draftChanges, MAX_CAPTION, MAX_TITLE, type PostDraft } from '../model';

export type { PostDraft };

export const VISIBILITY_OPTIONS: { label: string; value: PostVisibility }[] = [
  { label: 'Friends', value: 'friends' },
  { label: 'Only me', value: 'only_me' },
];

/** Title, caption, who sees it and (for a Roam) the map: shared by the composer and Edit. */
export function PostFields({ draft, onChange, isRoam, testID, scrollRef }: {
  draft: PostDraft; onChange: (next: PostDraft) => void; isRoam: boolean; testID?: string;
  /** The page's scroll view, when the fields sit in a page (not a sheet): keeps a focused field above the keyboard. */
  scrollRef?: RefObject<ScrollView | null>;
}) {
  const c = useThemeColors();
  const titleRef = useRef<TextInput>(null);
  const captionRef = useRef<TextInput>(null);
  const input = [styles.input, { color: c.text, backgroundColor: c.background, borderColor: c.border }];
  return (
    <View style={styles.fields}>
      <TextInput ref={titleRef} testID={testID ? `${testID}-title` : undefined} value={draft.title} onChangeText={(title) => onChange({ ...draft, title })}
        maxLength={MAX_TITLE} placeholder="Title" placeholderTextColor={c.mutedText} style={[input, styles.title]} accessibilityLabel="Title"
        onFocus={() => revealAboveKeyboard(scrollRef, titleRef.current)} />
      <TextInput ref={captionRef} testID={testID ? `${testID}-caption` : undefined} value={draft.caption} onChangeText={(caption) => onChange({ ...draft, caption })}
        maxLength={MAX_CAPTION} multiline placeholder="How did it go?" placeholderTextColor={c.mutedText}
        style={[input, styles.caption]} accessibilityLabel="Caption" textAlignVertical="top"
        onFocus={() => revealAboveKeyboard(scrollRef, captionRef.current)} />
      <ToggleGroup testID={testID ? `${testID}-visibility` : undefined} options={VISIBILITY_OPTIONS} value={draft.visibility}
        onChange={(visibility) => onChange({ ...draft, visibility })} />
      {isRoam ? (
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: c.text }]}>Show map</Text>
            <Text style={[styles.rowHint, { color: c.mutedText }]}>Start and finish stay hidden (200 m).</Text>
          </View>
          <Switch testID={testID ? `${testID}-map` : undefined} value={draft.showMap} onValueChange={(showMap) => onChange({ ...draft, showMap })}
            trackColor={{ true: c.primary, false: c.switchTrack }} ios_backgroundColor={c.switchTrack} thumbColor="#fff" accessibilityLabel="Show map" />
        </View>
      ) : null}
    </View>
  );
}

/** Edit inside the post's menu sheet (a second Modal opened while one closes is dropped on iOS). */
export function EditPostForm({ initial, isRoam, onSave, onCancel }: {
  initial: PostDraft; isRoam: boolean; onSave: (changes: UpdatePostInput) => Promise<boolean>; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const changes = draftChanges(initial, draft);
  const dirty = Object.keys(changes).length > 0;
  const save = async () => {
    setSaving(true);
    const ok = await onSave(changes);
    setSaving(false);
    if (ok) onCancel();
  };
  return (
    <View style={styles.fields}>
      <PostFields testID="edit-post" draft={draft} onChange={setDraft} isRoam={isRoam} />
      <Button testID="edit-post-save" title={dirty ? 'Save' : 'No changes to save'} onPress={save} loading={saving} disabled={!dirty} />
      <Button title="Cancel" variant="secondary" onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: spacing.md },
  input: { borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontFamily: type.weight.regular, fontSize: 15 },
  title: { fontFamily: type.weight.semibold, fontSize: 16, minHeight: 48 },
  caption: { minHeight: 88, maxHeight: 180 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: type.weight.semibold, fontSize: 15 },
  rowHint: { fontFamily: type.weight.regular, fontSize: 13 },
});
