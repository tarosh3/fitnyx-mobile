import AsyncStorage from '@react-native-async-storage/async-storage';
import { AlarmClock, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { cacheKeys } from '@/src/lib/cache/keys';
import { canScheduleExactAlarms, hasPermission, openExactAlarmSettings } from '@/src/lib/reminders';
import { spacing, type } from '@/src/styles/tokens';

/**
 * Without "Alarms & reminders" access Android delays the rest alert by up to
 * three quarters of the rest (15 s late on a 20 s rest, measured 2026-12-16).
 * Offered under the rest timer until it's allowed or closed.
 */
export function ExactAlarmHint() {
  const c = useThemeColors();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let live = true;
    const check = async () => {
      // Pointless while notifications are off: RestAlertHint asks for those first.
      const needed = (await hasPermission()) && !(await canScheduleExactAlarms()) && !(await AsyncStorage.getItem(cacheKeys.exactAlarmHintClosed));
      if (live) setShow(needed);
    };
    check().catch(() => undefined);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check().catch(() => undefined); });
    return () => { live = false; sub.remove(); };
  }, []);

  if (!show) return null;
  const close = () => { setShow(false); AsyncStorage.setItem(cacheKeys.exactAlarmHintClosed, '1').catch(() => undefined); };
  return (
    <View style={[styles.row, { borderTopColor: c.border }]}>
      <Pressable testID="exact-alarm-hint" onPress={() => openExactAlarmSettings().catch(() => undefined)} accessibilityRole="button" style={styles.main}>
        <AlarmClock size={18} color={c.accent} />
        <Text style={[styles.text, { color: c.mutedText }]}>
          With the phone locked, the alert can come late. <Text style={[styles.link, { color: c.accent }]}>Allow exact alarms</Text>
        </Text>
      </Pressable>
      <Pressable testID="exact-alarm-close" onPress={close} accessibilityRole="button" accessibilityLabel="Don’t show this again" hitSlop={4} style={styles.close}>
        <X size={18} color={c.mutedText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm },
  main: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { flex: 1, fontFamily: type.weight.regular, fontSize: 13, lineHeight: 18 },
  link: { fontFamily: type.weight.semibold },
  close: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
});
