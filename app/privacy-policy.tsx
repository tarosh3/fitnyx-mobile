import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/src/components/ui/Screen';
import { Card } from '@/src/components/ui/Card';
import { PageHeader } from '@/src/components/ui/PageHeader';
import { useThemeColors } from '@/src/hooks/useThemeColors';

const SECTIONS = [
  {
    title: '1. Information We Collect',
    body: 'We collect account details (name, email), onboarding information (age, height, weight, goals), workout logs, nutrition preferences, and AI coach conversations when you use FitNyx. When you record a Roam (run, walk or ride), we collect your device\'s precise location only while that recording is in progress — including while your screen is locked or the app is in the background — to map your route and measure distance, pace and speed. We never collect location when no Roam is being recorded.',
  },
  {
    title: '2. How We Use Data',
    body: 'We use your data to personalize workouts, calculate progress analytics, generate nutrition plans, and provide AI coaching responses. We do not sell personal data. Roam routes are stored with your account and are private by default: they show your activity history and stats (and activity totals to your AI coach), and are never used for advertising or sold or shared with third parties.',
  },
  {
    title: '3. What Other FitNyx Users Can See',
    body: 'Nothing you record is public. If you post a Roam or a workout, your FitNyx friends can see that post, its Props and comments; you can choose "Only me" instead. A post shows your Roam\'s route on a map only if you turn the map on for that post, and you can turn it off or delete the post at any time. Friends can see your name and username; other users see only your username. If you turn on "Show me on Global" in the Arena, your username and scores appear on the global leaderboard.\n\nTo draw maps, the app loads map tiles from OpenFreeMap or VersaTiles, and our server loads elevation tiles from Mapterhorn. These services see which map area is being drawn, never your account.',
  },
  {
    title: '4. AI Processing',
    body: 'AI responses may use relevant profile and activity data to generate personalized guidance. AI output is informational and is not medical advice.',
  },
  {
    title: '5. Data Retention & Deletion',
    body: 'We retain your data while your account is active and as required by law. You can delete your account and all associated data at any time from Settings → Delete Account.',
  },
  {
    title: '6. Security',
    body: 'We use reasonable administrative and technical safeguards to protect your data, but no system can guarantee absolute security.',
  },
  {
    title: '7. Your Rights',
    body: 'Depending on your location, you may request access, correction, deletion, or portability of your personal data.',
  },
  {
    title: '8. Crash & Diagnostics',
    body: 'We use Sentry to collect crash reports and performance diagnostics. These reports include a pseudonymous user ID and device information, and are used solely to fix defects and improve stability.',
  },
];

export default function PrivacyPolicyScreen() {
  const palette = useThemeColors();

  return (
    <Screen>
      <PageHeader title="Privacy Policy" subtitle="Last updated: December 10, 2026" backTo="/settings" />

      <Card style={{ gap: 10 }}>
        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.sectionWrap}>
            <Text style={[styles.sectionTitle, { color: palette.accent }]}>{section.title}</Text>
            <Text style={[styles.sectionBody, { color: palette.mutedText }]}>{section.body}</Text>
          </View>
        ))}

        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionTitle, { color: palette.accent }]}>Contact</Text>
          <Text style={[styles.sectionBody, { color: palette.mutedText }]}>For privacy requests: support@fitnyx.in</Text>
          <Pressable onPress={() => Linking.openURL('mailto:support@fitnyx.in')}>
            <Text style={{ color: palette.text, fontSize: 13, fontWeight: '700' }}>Email Support</Text>
          </Pressable>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionWrap: {
    gap: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  sectionBody: {
    fontSize: 13,
    lineHeight: 20,
  },
});
