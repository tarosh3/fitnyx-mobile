import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Input } from '@/src/components/ui/Input';
import { Button } from '@/src/features/workouts/ui/Chrome';
import { Sheet } from '@/src/features/workouts/ui/Sheet';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Squad } from '@/src/lib/api/squads';
import { radii, spacing, type } from '@/src/styles/tokens';
import { DEFAULT_GOAL, GOAL_CHOICES, MAX_MEMBERS, MAX_NAME, plural, spotsLeft } from '../model';
import { FriendPicker } from './FriendPicker';

export type SquadSheetMode = 'create' | 'edit' | 'invite';
export interface SquadDraft { name: string; goalDays: number; friendIds: string[] }

const TITLE: Record<SquadSheetMode, string> = { create: 'New squad', edit: 'Edit squad', invite: 'Invite friends' };

/** Make a squad, change its name and goal, or invite friends. A failure shows here, since a toast would sit under the sheet. */
export function SquadSheet({ mode, squad, busy, onClose, onSubmit }: {
  mode: SquadSheetMode | null; squad: Squad | null; busy: boolean; onClose: () => void;
  /** Throws an Error with user-facing text when it fails. */
  onSubmit: (mode: SquadSheetMode, draft: SquadDraft) => Promise<void>;
}) {
  const c = useThemeColors();
  const [shown, setShown] = useState<SquadSheetMode>('create'); // keeps the content while it slides away
  const [draft, setDraft] = useState<SquadDraft>({ name: '', goalDays: DEFAULT_GOAL, friendIds: [] });
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!mode) return;
    setShown(mode);
    setError(null);
    setDraft({ name: mode === 'edit' ? squad?.name ?? '' : '', goalDays: mode === 'edit' ? squad?.goal_days ?? DEFAULT_GOAL : DEFAULT_GOAL, friendIds: [] });
    // Only when it opens: a refresh behind the sheet must not wipe what's typed.
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (change: Partial<SquadDraft>) => { setError(null); setDraft((d) => ({ ...d, ...change })); };
  const submit = async () => {
    if (shown !== 'invite' && !draft.name.trim()) { setError('Give your squad a name.'); return; }
    try {
      await onSubmit(shown, draft);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const details = shown !== 'invite';
  const invites = shown !== 'edit';
  const max = shown === 'invite' && squad ? spotsLeft(squad) : MAX_MEMBERS - 1;
  return (
    <Sheet visible={!!mode} title={TITLE[shown]} onClose={onClose} testID="squad-sheet"
      subtitle={shown === 'invite' ? `${plural(max, 'place')} left` : undefined}
      footer={(
        <>
          {error ? <Text testID="squad-sheet-error" accessibilityLiveRegion="polite" style={[styles.error, { color: c.destructive }]}>{error}</Text> : null}
          <Button testID="squad-submit" loading={busy} disabled={shown === 'invite' && !draft.friendIds.length} onPress={submit}
            title={shown === 'edit' ? 'Save' : shown === 'invite' ? 'Send invites' : draft.friendIds.length ? `Create and invite ${draft.friendIds.length}` : 'Create squad'} />
        </>
      )}>
      <View style={styles.body}>
        {details ? (
          <>
            <Input testID="squad-name" label="Squad name" value={draft.name} onChangeText={(name) => set({ name })} maxLength={MAX_NAME}
              placeholder="Morning Crew" autoCapitalize="words" returnKeyType="done" />
            <View style={styles.block}>
              <Text style={[styles.label, { color: c.text }]}>Days each, every week</Text>
              <View style={styles.goals}>
                {GOAL_CHOICES.map((n) => {
                  const on = n === draft.goalDays;
                  return (
                    <Pressable key={n} testID={`squad-goal-${n}`} onPress={() => set({ goalDays: n })} accessibilityRole="radio" accessibilityState={{ checked: on }}
                      accessibilityLabel={plural(n, 'day')} style={[styles.goal, on ? { backgroundColor: c.primary, borderColor: c.primary } : { backgroundColor: c.surface, borderColor: c.border }]}>
                      <Text style={[styles.goalText, { color: on ? c.primaryText : c.text }]}>{n}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.hint, { color: c.mutedText }]}>Pick what everyone can keep. A workout or a Roam counts, once a day.</Text>
            </View>
          </>
        ) : null}
        {invites ? (
          <View style={styles.block}>
            {shown === 'create' ? <Text style={[styles.label, { color: c.text }]}>{`Invite friends (up to ${max})`}</Text> : null}
            <FriendPicker picked={draft.friendIds} onChange={(friendIds) => set({ friendIds })} max={max} onClose={onClose}
              hidden={shown === 'invite' && squad ? [...squad.members.map((m) => m.user.id), ...squad.pending.map((p) => p.id)] : []} />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, paddingBottom: spacing.sm },
  block: { gap: spacing.sm },
  label: { fontFamily: type.weight.semibold, fontSize: 14, marginLeft: 4 },
  goals: { flexDirection: 'row', gap: 6 },
  goal: { flex: 1, minHeight: 46, borderRadius: radii.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  goalText: { fontFamily: type.weight.bold, fontSize: 17 },
  hint: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 19, marginLeft: 4 },
  error: { fontFamily: type.weight.semibold, fontSize: 14, textAlign: 'center' },
});
