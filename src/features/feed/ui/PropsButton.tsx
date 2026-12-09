import { Flame } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, spacing, type } from '@/src/styles/tokens';

/** Props: one tap gives, another takes back. The flame pops when given (also from a double tap elsewhere). */
export function PropsButton({ given, count, onPress, testID }: { given: boolean; count: number; onPress: () => void; testID?: string }) {
  const c = useThemeColors();
  const scale = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!given) return;
    scale.setValue(0.6);
    Animated.spring(scale, { toValue: 1, friction: 3, tension: 180, useNativeDriver: true }).start();
  }, [given, scale]);
  const tint = given ? c.accent : c.mutedText;
  return (
    <Pressable testID={testID} onPress={onPress} hitSlop={6} accessibilityRole="button"
      accessibilityState={{ selected: given }} accessibilityLabel={given ? `You gave props. ${count} in all. Tap to take them back` : `Give props. ${count} so far`}
      style={({ pressed }) => [styles.btn, given && { backgroundColor: c.accentSoft }, pressed && styles.pressed]}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Flame size={20} color={tint} fill={given ? c.accent : 'transparent'} strokeWidth={2} />
      </Animated.View>
      <Text style={[styles.label, { color: given ? c.accent : c.text }]}>{count === 1 ? '1 Prop' : count > 1 ? `${count} Props` : 'Props'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 36, paddingHorizontal: spacing.md, borderRadius: radii.pill },
  pressed: { opacity: 0.75 },
  label: { fontFamily: type.weight.semibold, fontSize: 14 },
});
