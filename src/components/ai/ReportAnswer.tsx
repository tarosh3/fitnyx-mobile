import { Flag } from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { reportFiloAnswer, type AIReportReason } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';

const REASONS: { value: AIReportReason; label: string }[] = [
  { value: 'unsafe', label: 'Wrong or unsafe' },
  { value: 'abuse', label: 'Offensive' },
  { value: 'nudity', label: 'Sexual' },
  { value: 'other', label: 'Something else' },
];

/** Report one of Filo's answers, without leaving the chat (Google Play requires this for AI content). */
export function ReportAnswer({ text }: { text: string }) {
  const c = useThemeColors();
  const [step, setStep] = useState<'idle' | 'ask' | 'sent' | 'failed'>('idle');
  const sending = useRef(false);

  const send = async (reason: AIReportReason) => {
    if (sending.current) return;
    sending.current = true;
    try {
      await reportFiloAnswer(text, reason);
      setStep('sent');
    } catch {
      setStep('failed');
    } finally {
      sending.current = false;
    }
  };

  if (step === 'sent') return <Text accessibilityLiveRegion="polite" style={[styles.note, { color: c.mutedText }]}>Thanks. We’ll look at this answer.</Text>;
  return (
    <View style={styles.wrap}>
      <Pressable testID="report-answer" onPress={() => setStep(step === 'idle' ? 'ask' : 'idle')} hitSlop={8} accessibilityRole="button"
        accessibilityLabel="Report this answer" accessibilityState={{ expanded: step !== 'idle' }} style={styles.open}>
        <Flag size={14} color={c.mutedText} /><Text style={[styles.note, { color: c.mutedText }]}>Report</Text>
      </Pressable>
      {step !== 'idle' ? (
        <>
          <Text style={[styles.note, { color: step === 'failed' ? c.destructive : c.text }]}>
            {step === 'failed' ? 'Couldn’t send it. Check your connection and try again.' : 'What’s wrong with this answer?'}
          </Text>
          <View style={styles.reasons}>
            {REASONS.map((r) => (
              <Pressable key={r.value} testID={`report-answer-${r.value}`} onPress={() => send(r.value)} accessibilityRole="button"
                style={({ pressed }) => [styles.reason, { backgroundColor: c.surface, borderColor: c.border }, pressed && styles.pressed]}>
                <Text style={[styles.reasonText, { color: c.text }]}>{r.label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  open: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 28 },
  note: { fontFamily: type.weight.medium, fontSize: 13, lineHeight: 18 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reason: { minHeight: 40, paddingHorizontal: spacing.base, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  reasonText: { fontFamily: type.weight.semibold, fontSize: 13 },
});
