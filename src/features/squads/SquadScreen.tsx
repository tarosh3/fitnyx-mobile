import { MoreHorizontal, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bottomNavClearance } from '@/src/components/navigation/bottomNavLayout';
import { BrandLoader } from '@/src/components/ui/BrandLoader';
import { PageHeader } from '@/src/components/ui/PageHeader';
import { Screen } from '@/src/components/ui/Screen';
import { FriendRow, RowButton } from '@/src/features/friends/ui/FriendRow';
import { Empty } from '@/src/features/progress/ui/bits';
import { useToast } from '@/src/features/workouts/ui/Toast';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import {
  acceptSquad, cancelSquadInvite, createSquad, declineSquad, inviteToSquad, leaveSquad, nudgeInSquad, removeFromSquad, updateSquad,
  type SquadState,
} from '@/src/lib/api/squads';
import { haptic } from '@/src/lib/haptics';
import { useWorkoutOverlayInset } from '@/src/providers/WorkoutOverlayProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { useSquad } from './data';
import { needed, plural, shortName, spotsLeft } from './model';
import { InviteCard } from './ui/InviteCard';
import { MemberRow } from './ui/MemberRow';
import { SquadHero } from './ui/SquadHero';
import { SquadIntro } from './ui/SquadIntro';
import { SquadMenu, type SquadMenuTarget } from './ui/SquadMenu';
import { SquadSheet, type SquadDraft, type SquadSheetMode } from './ui/SquadSheet';

/** My squad: this week's goal, who has done their part, and nudges. */
export function SquadScreen() {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const overlay = useWorkoutOverlayInset();
  const toast = useToast();
  const { on, state, today, loading, refresh, busy, run } = useSquad();
  const [sheet, setSheet] = useState<SquadSheetMode | null>(null);
  const [menu, setMenu] = useState<SquadMenuTarget | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const squad = state?.squad ?? null;
  const invites = state?.invites ?? [];
  const captain = !!squad?.members.find((m) => m.me)?.captain;

  const pull = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  /** A change made on the page itself: the answer is a toast. */
  const change = async (key: string, fn: () => Promise<SquadState>, done: string | null) => {
    try {
      if (await run(key, fn) && done) toast(done, 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const submit = async (mode: SquadSheetMode, d: SquadDraft) => {
    const ok = await run('sheet', () => (mode === 'create' ? createSquad(d.name, d.goalDays, d.friendIds)
      : mode === 'edit' ? updateSquad({ name: d.name, goal_days: d.goalDays }) : inviteToSquad(d.friendIds)));
    if (!ok) return;
    setSheet(null);
    toast(mode === 'create' ? 'Your squad is ready' : mode === 'edit' ? 'Saved' : `${plural(d.friendIds.length, 'invite')} sent`, 'success');
  };

  return (
    <Screen scroll={false} contentContainerStyle={styles.content}>
      <PageHeader title={squad?.name ?? 'Squad'} backTo="/" right={squad ? (
        <Pressable testID="squad-more" onPress={() => setMenu('squad')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Squad options"
          style={[styles.more, { backgroundColor: c.card, borderColor: c.border }]}>
          <MoreHorizontal size={20} color={c.text} />
        </Pressable>
      ) : undefined} />
      {!on || !state ? (
        on && loading ? <BrandLoader style={styles.spinner} color={c.accent} /> : <Empty text={on ? 'Squads need a connection the first time.' : 'Squads are taking a short break.'} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.body, { paddingBottom: bottomNavClearance(insets.bottom) + spacing['2xl'] + overlay }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={c.accent} />}>
          {invites.map((i) => (
            <InviteCard key={i.squad_id} invite={i} disabled={!!busy} busy={busy === `accept:${i.squad_id}` ? 'accept' : busy === `decline:${i.squad_id}` ? 'decline' : null}
              onAccept={() => change(`accept:${i.squad_id}`, () => acceptSquad(i.squad_id), `You’re in ${i.name}`)}
              onDecline={() => change(`decline:${i.squad_id}`, () => declineSquad(i.squad_id), null)} />
          ))}
          {!squad ? <SquadIntro onCreate={() => setSheet('create')} /> : (
            <>
              <SquadHero squad={squad} today={today} />
              {squad.members.map((m) => (
                <MemberRow key={m.user.id} member={m} needed={needed(squad).includes(m)} goal={squad.goal_days} week={squad.week} today={today} busy={busy === `nudge:${m.user.id}`}
                  onNudge={() => { haptic.light(); change(`nudge:${m.user.id}`, () => nudgeInSquad(m.user.id), `Nudged ${shortName(m)}`); }}
                  onMenu={captain && !m.me ? () => setMenu(m) : undefined} />
              ))}
              {squad.pending.length ? (
                <View>
                  <Text style={[styles.section, { color: c.text }]}>Invited</Text>
                  {squad.pending.map((p) => (
                    <FriendRow key={p.id} user={p}>
                      <RowButton testID={`squad-cancel-${p.id}`} label="Cancel" busy={busy === `cancel:${p.id}`}
                        onPress={() => change(`cancel:${p.id}`, () => cancelSquadInvite(p.id), 'Invite cancelled')} />
                    </FriendRow>
                  ))}
                </View>
              ) : null}
              {spotsLeft(squad) > 0 ? (
                <Pressable testID="squad-invite" onPress={() => setSheet('invite')} accessibilityRole="button"
                  style={({ pressed }) => [styles.invite, { borderColor: c.border }, pressed && styles.pressed]}>
                  <Plus size={20} color={c.accent} /><Text style={[styles.inviteText, { color: c.accent }]}>Invite friends · {plural(spotsLeft(squad), 'place')} left</Text>
                </Pressable>
              ) : null}
              <Text style={[styles.note, { color: c.mutedText }]}>A workout or a Roam counts, once a day. Your squad sees which days you trained, never what you did.</Text>
            </>
          )}
        </ScrollView>
      )}
      <SquadSheet mode={sheet} squad={squad} busy={busy === 'sheet'} onClose={() => setSheet(null)} onSubmit={submit} />
      <SquadMenu target={menu} squad={squad} captain={captain} busy={busy === 'menu'} onClose={() => setMenu(null)}
        onEdit={() => { setMenu(null); setTimeout(() => setSheet('edit'), 350); /* iOS drops a Modal opened while another closes */ }}
        onLeave={async () => { if (await run('menu', leaveSquad)) { setMenu(null); toast('You left the squad', 'success'); } }}
        onRemove={async (m) => { if (await run('menu', () => removeFromSquad(m.user.id))) { setMenu(null); toast(`Removed ${shortName(m)}`, 'success'); } }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 0, gap: spacing.md },
  spinner: { marginTop: spacing.xl },
  body: { gap: spacing.md },
  more: { width: 38, height: 38, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  section: { fontFamily: type.weight.semibold, fontSize: 16, marginTop: spacing.sm },
  invite: { minHeight: 56, borderRadius: radii.xl, borderWidth: 1, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.base },
  pressed: { opacity: 0.7 },
  inviteText: { fontFamily: type.weight.semibold, fontSize: 15 },
  note: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 19, textAlign: 'center', paddingHorizontal: spacing.base },
});
