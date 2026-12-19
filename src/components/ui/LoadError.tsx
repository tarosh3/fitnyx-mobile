import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, spacing, type } from '@/src/styles/tokens';

/** A section that couldn't load: says so and offers another try (it also reloads by itself, useServerBack). */
export function LoadError({ message, onRetry, testID }: { message: string; onRetry: () => unknown; testID?: string }) {
  const c = useThemeColors();
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try { await onRetry(); } finally { setBusy(false); }
  };
  return (
    <View testID={testID} style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Text accessibilityLiveRegion="polite" style={[styles.text, { color: c.mutedText }]}>{message}</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={retry} style={styles.button}>
        <Text style={[styles.action, { color: c.accent }]}>{busy ? 'Trying…' : 'Try again'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', borderRadius: radii.lg, borderWidth: 1, gap: spacing.xs, padding: spacing.base },
  text: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  button: { justifyContent: 'center', minHeight: 44, paddingHorizontal: spacing.base },
  action: { fontFamily: type.weight.semibold, fontSize: 14 },
});
