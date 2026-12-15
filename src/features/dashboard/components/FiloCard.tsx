import { ArrowUp, ChevronDown } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FiloMark } from '@/src/components/ai/FiloMark';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, spacing, type } from '@/src/styles/tokens';

/**
 * Filo's place in the app since Roam took the dock's centre: today's insight,
 * and a message field that opens the chat.
 */
export function FiloCard({ insight, onAsk }: { insight: string; onAsk: () => void }) {
  const c = useThemeColors();
  const [open, setOpen] = useState(false);
  return (
    <View testID="home-coach-section" style={[styles.card, { backgroundColor: c.card }]}>
      <Pressable testID="home-insight" accessibilityRole="button" accessibilityLabel={`Filo’s daily insight. ${insight}`}
        accessibilityHint={`${open ? 'Collapse' : 'Expand'} the displayed advice.`} accessibilityState={{ expanded: open }}
        onPress={() => setOpen((previous) => !previous)} style={styles.insightRow}>
        <FiloMark size={40} />
        <View style={styles.copy}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: c.mutedText }]}>Filo’s daily insight</Text>
            <ChevronDown size={16} color={c.mutedText} style={open ? styles.chevronOpen : undefined} />
          </View>
          <Text style={[styles.insight, { color: c.text }]} numberOfLines={open ? undefined : 2}>{insight}</Text>
        </View>
      </Pressable>
      <Pressable testID="home-coach" accessibilityRole="button" accessibilityLabel="Ask Filo, your AI coach"
        accessibilityHint="Opens your fitness coach conversation" onPress={onAsk}
        style={({ pressed }) => [styles.field, { backgroundColor: c.surface, borderColor: c.border }, pressed && styles.pressed]}>
        <Text style={[styles.placeholder, { color: c.mutedText }]}>Ask Filo about training, food, rest…</Text>
        <View style={[styles.send, { backgroundColor: c.accentSoft }]}><ArrowUp size={18} strokeWidth={2.2} color={c.accent} /></View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.md, borderRadius: radii['2xl'] },
  insightRow: { flexDirection: 'row', gap: spacing.md, minHeight: 48 },
  copy: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  name: { flexShrink: 1, fontFamily: type.weight.medium, fontSize: 13, lineHeight: 18 },
  insight: { fontFamily: type.weight.medium, fontSize: 16, lineHeight: 23, letterSpacing: -0.2 },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  // Looks like the chat's own message field: Filo is somewhere to write, not a button to press.
  field: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, borderRadius: radii.xl, borderWidth: 1, paddingLeft: spacing.base, paddingRight: spacing.sm, paddingVertical: 6 },
  placeholder: { flex: 1, fontFamily: type.weight.regular, fontSize: 15, lineHeight: 21 },
  send: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.75 },
});
