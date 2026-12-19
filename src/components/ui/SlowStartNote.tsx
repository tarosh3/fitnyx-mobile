import React, { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { spacing, type } from '@/src/styles/tokens';

const SHOW_AFTER_MS = 5_000;

/** Under a loader: nothing at first, then says why it's slow (the server is waking up).
 * Pass `color` on screens that ignore the theme. */
export function SlowStartNote({ color }: { color?: string }) {
  const c = useThemeColors();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={[styles.text, { color: color ?? c.mutedText }]}>
      Still connecting. This can take up to a minute.
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 20, marginTop: spacing.md, textAlign: 'center' },
});
