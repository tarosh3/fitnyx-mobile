import { ArrowRight } from 'lucide-react-native';
import { usePathname, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bottomNavClearance, isBottomNavRoute } from '@/src/components/navigation/bottomNavLayout';
import { ActivityTypeIcon } from '@/src/features/roam/components/ActivityTypeIcon';
import { formatDuration } from '@/src/features/roam/geo';
import { activeElapsedMs, getRecordingFor, subscribe, type RecordingMeta } from '@/src/features/roam/recordingStore';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { useAICoach } from '@/src/providers/AICoachProvider';
import { useAuth } from '@/src/providers/AuthProvider';
import { useSetRoamOverlayInset, useWorkoutOverlayInset } from '@/src/providers/WorkoutOverlayProvider';
import { elevation, radii, spacing, type } from '@/src/styles/tokens';

/**
 * A Roam in progress, shown above the dock on every tab. Without it the only
 * sign of an open Roam (after a restart, say) was a button on the Roam screen.
 */
export function RoamIndicator() {
  const c = useThemeColors();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { user, onboardingComplete, isAuthOpen } = useAuth();
  const { isOpen: coachOpen } = useAICoach();
  const workoutInset = useWorkoutOverlayInset();
  const setInset = useSetRoamOverlayInset();
  const [meta, setMeta] = useState<RecordingMeta | null>(null);
  const [now, setNow] = useState(Date.now());
  const [height, setHeight] = useState(0);
  const [keyboard, setKeyboard] = useState(false);

  const read = useCallback(() => {
    void getRecordingFor(user?.id).then(setMeta).catch(() => undefined);
  }, [user?.id]);
  // The store has no "cleared" event, so a discard or save is picked up on the next screen change.
  useEffect(read, [read, pathname]);
  useEffect(() => {
    const updates = subscribe((_, m) => setMeta({ ...m }));
    const active = AppState.addEventListener('change', (s) => { if (s === 'active') read(); });
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { updates(); active.remove(); show.remove(); hide.remove(); };
  }, [read]);

  const hidden = !meta || !user || !onboardingComplete || isAuthOpen || coachOpen || keyboard
    || !isBottomNavRoute(pathname) || pathname === '/roam' || pathname.startsWith('/auth');
  useEffect(() => {
    if (hidden) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hidden]);
  useEffect(() => {
    setInset(hidden ? 0 : height + spacing.md);
    return () => setInset(0);
  }, [hidden, height, setInset]);
  if (hidden || !meta) return null;

  const state = meta.finishedAtMs ? 'Not saved yet' : meta.status === 'paused' ? 'Paused' : 'Recording';
  const time = formatDuration(activeElapsedMs(meta, meta.finishedAtMs ?? now) / 1000);
  return (
    <View pointerEvents="box-none" style={[styles.container, {
      bottom: bottomNavClearance(insets.bottom) + spacing.md + workoutInset,
      paddingLeft: Math.max(insets.left, spacing.base), paddingRight: Math.max(insets.right, spacing.base),
    }]}>
      <Pressable testID="roam-indicator" onPress={() => router.push('/roam/record')} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        accessibilityRole="button" accessibilityLabel={`Open your Roam. ${state}. ${time}`}
        style={({ pressed }) => [styles.bar, { backgroundColor: c.hero.to, borderColor: c.hero.line }, pressed && styles.pressed]}>
        <View style={[styles.icon, { backgroundColor: c.hero.from }]}>
          <ActivityTypeIcon type={meta.type} size={22} color={c.hero.accent} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: c.hero.muted }]}>Roam</Text>
          <View style={styles.line}>
            <Text style={[styles.time, { color: c.hero.text }]}>{time}</Text>
            <Text style={[styles.state, { color: c.hero.accent }]}>{state}</Text>
          </View>
        </View>
        <ArrowRight size={18} color={c.hero.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 0, right: 0, zIndex: 40, alignItems: 'center' },
  bar: { width: '100%', maxWidth: 520, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderRadius: radii['2xl'], ...elevation.sm },
  pressed: { opacity: 0.8 },
  icon: { width: 48, height: 48, borderRadius: radii.lg, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontFamily: type.weight.medium, fontSize: 12, lineHeight: 17 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm },
  time: { fontFamily: type.weight.bold, fontSize: 22, lineHeight: 28, fontVariant: ['tabular-nums'] },
  state: { fontFamily: type.weight.semibold, fontSize: 12, lineHeight: 18 },
});
