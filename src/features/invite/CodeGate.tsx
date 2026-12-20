import { useRouter } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/src/components/ui/Button';
import { Screen } from '@/src/components/ui/Screen';
import { InviteRedeemForm } from '@/src/features/invite/InviteRedeemForm';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { useAuth } from '@/src/providers/AuthProvider';
import { radii, spacing, type } from '@/src/styles/tokens';

interface Props {
  icon: LucideIcon;
  title: string;
  text: string;
  submitLabel: string;
}

/** The screen that waits for a code: before the first entry, and once access has run out. */
export function CodeGate({ icon: Icon, title, text, submitLabel }: Props) {
  const router = useRouter();
  const c = useThemeColors();
  const { user, loading, signOut } = useAuth();
  // Deliberate sign-out clears `user` while this screen is still mounted —
  // without the flag the !user bounce below flashes /login before signOut's
  // own navigation to the landing screen wins.
  const [signingOut, setSigningOut] = useState(false);

  // The redeem call needs a Supabase JWT — without one, back to login.
  useEffect(() => {
    if (!loading && !user && !signingOut) router.replace('/login');
  }, [loading, user, signingOut]);

  const handleSignOut = () => {
    setSigningOut(true);
    signOut().catch(() => setSigningOut(false));
  };

  return (
    <Screen scroll contentContainerStyle={styles.center}>
      <View style={[styles.icon, { backgroundColor: c.accentSoft }]}><Icon size={34} color={c.accent} strokeWidth={1.8} /></View>
      <Text style={[styles.title, { color: c.text }]} accessibilityRole="header">{title}</Text>
      <Text style={[styles.text, { color: c.mutedText }]}>{text}</Text>
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <InviteRedeemForm submitLabel={submitLabel} />
      </View>
      <Button title="Sign out" variant="ghost" onPress={handleSignOut} loading={signingOut} style={styles.out} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: spacing.md },
  icon: { width: 72, height: 72, borderRadius: radii['2xl'], alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: type.weight.extrabold, fontSize: 26, letterSpacing: -0.4, textAlign: 'center' },
  text: { fontFamily: type.weight.regular, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  card: { alignSelf: 'stretch', borderRadius: radii['2xl'], borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, marginTop: spacing.md },
  out: { alignSelf: 'stretch' },
});
