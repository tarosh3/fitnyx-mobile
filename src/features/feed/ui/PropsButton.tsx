import { Flame } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { useReducedMotion } from 'react-native-reanimated';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, spacing, type } from '@/src/styles/tokens';

/** Props: one tap gives, another takes back. The flame pops in a ring when given (also from a double tap on the picture). */
export function PropsButton({ given, count, onPress, testID }: { given: boolean; count: number; onPress: () => void; testID?: string }) {
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current || reduced) {
      first.current = false;
      return;
    }
    scale.setValue(given ? 0.6 : 0.85);
    Animated.spring(scale, { toValue: 1, friction: given ? 3 : 6, tension: 180, useNativeDriver: true }).start();
    if (!given) return;
    ring.setValue(0);
    Animated.timing(ring, { toValue: 1, duration: 420, useNativeDriver: true }).start();
  }, [given, ring, scale, reduced]);
  const tint = given ? c.accent : c.text;
  return (
    <Pressable testID={testID} onPress={onPress} hitSlop={4} accessibilityRole="button"
      accessibilityState={{ selected: given }} accessibilityLabel={given ? `You gave props. ${count} in all. Tap to take them back` : `Give props. ${count} so far`}
      style={({ pressed }) => [styles.btn, { backgroundColor: given ? c.accentSoft : 'transparent' }, pressed && styles.pressed]}>
      <View>
        <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: c.accent,
          opacity: ring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.7, 0] }),
          transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.7] }) }] }]} />
        <Animated.View style={{ transform: [{ scale }] }}>
          <Flame size={22} color={tint} fill={given ? c.accent : 'transparent'} strokeWidth={2} />
        </Animated.View>
      </View>
      <Text maxFontSizeMultiplier={1.2} adjustsFontSizeToFit style={[styles.label, { color: given ? c.accent : c.text }]} numberOfLines={1}>{count === 1 ? '1 Prop' : count > 1 ? `${count} Props` : 'Props'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { flexShrink: 1, marginLeft: -8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.sm, borderRadius: radii.pill },
  ring: { position: 'absolute', left: -5, top: -5, width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
  pressed: { opacity: 0.75 },
  label: { flexShrink: 1, fontFamily: type.weight.semibold, fontSize: 14, fontVariant: ['tabular-nums'] },
});
