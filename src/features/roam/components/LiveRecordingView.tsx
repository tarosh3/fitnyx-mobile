import { Pause, Play, Square } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { type } from '@/src/styles/tokens';

import { addActivity } from '@/src/features/goals/model';
import { GoalRingsRow } from '@/src/features/goals/ui/GoalRings';
import { GhostLiveCard } from '@/src/features/roam/components/GhostCards';
import { RouteMap } from '@/src/features/roam/components/RouteMap';
import { StatTile } from '@/src/features/roam/components/StatTile';
import { VehicleBanner } from '@/src/features/roam/components/VehicleBanner';
import { currentSpeedMps, formatDistance, formatDuration, formatSpeed } from '@/src/features/roam/geo';
import { coordAtDistance, raceState, startsNear, type GhostTarget } from '@/src/features/roam/ghost';
import { getGhost } from '@/src/features/roam/ghostStore';
import { getGoalTracker, roamActivity, type GoalTracker } from '@/src/features/roam/goalTracker';
import type { RoamRecording } from '@/src/features/roam/useRoamRecording';
import { useThemeColors } from '@/src/hooks/useThemeColors';

interface Props {
  recording: RoamRecording;
  onFinish: () => void;
}

/**
 * The live screen: map following you, big distance, time, speed, controls.
 * Pause and Finish are pinned; everything above them scrolls when the phone is
 * too short for it (goals + a race card used to push Finish off the screen).
 */
export function LiveRecordingView({ recording, onFinish }: Props) {
  const palette = useThemeColors();
  const { meta, stats, elapsedMs } = recording;
  const [tracker, setTracker] = useState<GoalTracker | null>(null);
  const [ghost, setGhost] = useState<GhostTarget | null>(null);
  useEffect(() => {
    getGoalTracker(meta?.clientId).then(setTracker);
    getGhost(meta?.clientId).then(setGhost);
  }, [meta?.clientId]);
  // Changes with each GPS batch, not with the clock, so the map isn't redrawn every second.
  const race = useMemo(() => {
    if (!ghost) return null;
    const progress = { distanceM: stats?.distanceM ?? 0, movingSec: stats?.movingTimeSec ?? 0, splits: stats?.splits ?? [] };
    const state = raceState(ghost.curve, progress);
    const ghostM = state.kind === 'racing' ? state.ghostM : state.kind === 'done' ? ghost.distanceM : 0;
    // Drawn only on the same loop: a ghost dot across town says nothing.
    const map = ghost.path && startsNear(ghost.path, stats?.route[0])
      ? { path: ghost.path.coords, coord: coordAtDistance(ghost.path, ghostM) }
      : null;
    return { state, map };
  }, [ghost, stats]);
  if (!meta) return null;
  const paused = meta.status === 'paused';
  // Speed in km/h for every Roam type (runs and walks too — not min/km pace).
  const rate = formatSpeed(stats?.avgSpeedMps ?? 0);
  // Live speed from the last few seconds of fixes (re-evaluated each second
  // with the clock). null = no recent fix; 0 = standing still.
  const now = paused ? null : currentSpeedMps(recording.points, (Date.now() - meta.startedAtMs) / 1000);
  const rateNow = now == null ? '--' : formatSpeed(now);
  const nowLabel = paused ? 'Paused' : now == null ? 'Finding GPS' : now === 0 ? 'Stopped' : 'Speed now';
  // This Roam in goal terms; the rings add what the day had before it.
  const roam = roamActivity(meta.type, stats, tracker?.weightKg ?? null);
  const showSteps = meta.type !== 'cycle' && stats?.steps != null;
  const showKcal = !!tracker?.weightKg;

  return (
    <View style={styles.wrap}>
      <ScrollView testID="live-scroll" style={styles.scroll} contentContainerStyle={styles.content} nestedScrollEnabled showsVerticalScrollIndicator={false} alwaysBounceVertical={false}>
      <RouteMap live route={stats?.route ?? NO_ROUTE} vehicleRanges={stats?.vehicleRanges} ghost={race?.map} style={styles.map} />
      {ghost && race ? <GhostLiveCard ghost={ghost} state={race.state} /> : null}

      {stats?.inVehicleNow ? (
        <VehicleBanner message="Looks like you're in a vehicle — this stretch won't count toward your Roam." />
      ) : null}
      {paused ? (
        <Text style={[styles.paused, { color: palette.warning }]}>PAUSED — distance isn't recorded</Text>
      ) : null}

      <View style={[styles.panel, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <StatTile big label="Distance" value={formatDistance(stats?.distanceM ?? 0)} />
        <View style={styles.row}>
          <StatTile label="Time" value={formatDuration(elapsedMs / 1000)} />
          <StatTile label={nowLabel} value={rateNow} accent={!paused && now != null && now > 0} />
          <StatTile label="Avg speed" value={rate} />
        </View>
        {showSteps || showKcal ? (
          <View style={styles.row}>
            {showSteps ? <StatTile label="Steps" value={roam.steps.toLocaleString('en-US')} /> : null}
            {showKcal ? <StatTile label="Calories" value={`${roam.kcal} kcal`} /> : null}
          </View>
        ) : null}
      </View>

      {tracker?.goals.length ? (
        <View style={[styles.goals, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={[styles.goalsLabel, { color: palette.mutedText }]}>TODAY’S GOALS</Text>
          <GoalRingsRow goals={tracker.goals} day={addActivity(tracker.before, roam)} size={56} />
        </View>
      ) : null}
      </ScrollView>

      <View style={styles.controls}>
        <Pressable
          onPress={paused ? recording.resume : recording.pause}
          style={[styles.control, { backgroundColor: palette.surface, borderColor: palette.border }]}
          accessibilityLabel={paused ? 'Resume' : 'Pause'}
        >
          {paused ? <Play size={26} color={palette.text} /> : <Pause size={26} color={palette.text} />}
          <Text style={[styles.controlText, { color: palette.text }]}>{paused ? 'RESUME' : 'PAUSE'}</Text>
        </Pressable>
        <Pressable
          onPress={onFinish}
          style={[styles.control, { backgroundColor: palette.primary, borderColor: palette.primary }]}
          accessibilityLabel="Finish"
        >
          <Square size={22} color={palette.primaryText} fill={palette.primaryText} />
          <Text style={[styles.controlText, { color: palette.primaryText }]}>FINISH</Text>
        </Pressable>
      </View>
    </View>
  );
}

const NO_ROUTE: [number, number][] = []; // stable, so the memoized map doesn't re-render

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: 12 },
  scroll: { flex: 1 },
  // Fills the screen, or grows past it and scrolls.
  content: { flexGrow: 1, gap: 12 },
  map: { flexGrow: 1, flexShrink: 0, flexBasis: 190, minHeight: 190 },
  paused: { textAlign: 'center', fontSize: 12, fontFamily: type.weight.extrabold, letterSpacing: 1 },
  panel: { borderRadius: 18, borderWidth: 1, paddingVertical: 8 },
  goals: { borderRadius: 18, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 8, gap: 8 },
  goalsLabel: { textAlign: 'center', fontSize: 11, fontFamily: type.weight.extrabold, letterSpacing: 1.2 },
  row: { flexDirection: 'row' },
  controls: { flexDirection: 'row', gap: 12 },
  control: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  controlText: { fontSize: 14, fontFamily: type.weight.extrabold, letterSpacing: 1.2 },
});
