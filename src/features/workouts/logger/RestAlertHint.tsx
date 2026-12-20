import { X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { answerRestAlertOffer, canOfferRestAlert } from '@/src/lib/restAlert';
import { spacing, type } from '@/src/styles/tokens';

/** At the first rest: says what notifications are for before Android or iOS asks. Shown until answered. */
export function RestAlertHint() {
  const c = useThemeColors();
  const [offer, setOffer] = useState(false);
  useEffect(() => {
    let live = true;
    canOfferRestAlert().then((yes) => { if (live) setOffer(yes); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!offer) return null;
  const answer = (yes: boolean) => {
    setOffer(false);
    answerRestAlertOffer(yes).catch(() => undefined);
  };
  return (
    <View testID="rest-alert-hint" style={styles.row}>
      <Text style={[styles.text, { color: c.mutedText }]}>Phone locked? Get a buzz when rest is over.</Text>
      <Pressable onPress={() => answer(true)} accessibilityRole="button" hitSlop={10}>
        <Text style={[styles.on, { color: c.accent }]}>Turn on</Text>
      </Pressable>
      <Pressable onPress={() => answer(false)} accessibilityRole="button" accessibilityLabel="No thanks" hitSlop={10}>
        <X size={16} color={c.mutedText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, fontFamily: type.weight.medium, fontSize: 13, lineHeight: 18 },
  on: { fontFamily: type.weight.semibold, fontSize: 14 },
});
