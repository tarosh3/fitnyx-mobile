import { useLocalSearchParams, useRouter } from 'expo-router';
import { Share2, X } from 'lucide-react-native';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SystemBars } from '@/src/components/ui/SystemBars';
import { BrandLoader } from '@/src/components/ui/BrandLoader';
import { CARD_SIZE } from '@/src/features/share/cards/parts';
import { captureCard, shareCardImage } from '@/src/features/share/shareImage';
import { Button } from '@/src/features/workouts/ui/Chrome';
import { useToast } from '@/src/features/workouts/ui/Toast';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { useAuth } from '@/src/providers/AuthProvider';
import { spacing, type } from '@/src/styles/tokens';
import { useYearRecap } from './data';
import { recapYear } from './model';
import { recapSlides } from './slides';
import { RecapShareCard } from './ui/RecapShareCard';
import { SlideView } from './ui/SlideView';

/** "Your <year> in FitNyx": tap through the slides, share the last one (`?year=`, else the year on offer, else this one). */
export function RecapScreen() {
  const params = useLocalSearchParams<{ year?: string }>();
  const year = Number(params.year) || recapYear(new Date()) || new Date().getFullYear();
  const c = useThemeColors();
  const p = c.share.night;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { userProfile } = useAuth();
  const { recap, loading, failed, reload } = useYearRecap(year);
  const slides = useMemo(() => (recap ? recapSlides(recap) : []), [recap]);
  const [index, setIndex] = useState(0);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [sharing, setSharing] = useState(false);
  const cardRef = useRef<View>(null);
  const at = Math.min(index, Math.max(0, slides.length - 1));
  const slide = slides[at];
  const last = at === slides.length - 1;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const go = (by: number) => setIndex(Math.max(0, Math.min(slides.length - 1, at + by)));

  const share = async () => {
    setSharing(true);
    try {
      const uri = await captureCard(cardRef, 'story');
      await shareCardImage(uri, `${year} recap`);
    } catch (e) {
      toast((e as Error).message || 'Couldn’t share the card', 'error');
    } finally {
      setSharing(false);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => setArea({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
  const scale = Math.min(1, area.width / CARD_SIZE.story.width, area.height / CARD_SIZE.story.height);

  return (
    <View testID="recap-screen" style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }]}>
      <SystemBars style="light" />
      <View style={styles.top}>
        <View style={styles.bars}>
          {slides.map((s, i) => <View key={s.id} style={[styles.bar, { backgroundColor: i <= at ? p.accent : p.faint }]} />)}
        </View>
        <Pressable testID="recap-close" onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close recap" style={styles.close}>
          <X size={24} color={p.text} />
        </Pressable>
      </View>

      {!recap ? (
        <View style={styles.center}>
          {loading ? <BrandLoader color={p.accent} /> : (
            <>
              <Text style={[styles.message, { color: p.text }]}>{failed ? 'Your recap needs a connection the first time.' : 'Nothing to show yet.'}</Text>
              <Button title="Try again" variant="secondary" onPress={reload} style={styles.noGrow} />
            </>
          )}
        </View>
      ) : slide?.id === 'summary' ? (
        <View style={styles.center} onLayout={onLayout}>
          {area.width > 0 ? (
            <View style={{ transform: [{ scale }], marginVertical: -(CARD_SIZE.story.height * (1 - scale)) / 2, marginHorizontal: -(CARD_SIZE.story.width * (1 - scale)) / 2 }}>
              <RecapShareCard ref={cardRef} recap={recap} name={userProfile?.first_name ?? ''} />
            </View>
          ) : null}
        </View>
      ) : slide ? (
        // Tap the left third to go back, anywhere else to go on (like stories).
        <Pressable testID="recap-tap" style={styles.body} onPress={(e) => go(e.nativeEvent.locationX < area.width * 0.3 ? -1 : 1)}
          onLayout={onLayout} accessible={false}>
          <SlideView slide={slide} />
        </Pressable>
      ) : null}

      {recap ? (
        <View style={styles.actions}>
          {at > 0 ? <Button testID="recap-back" title="Back" variant="quiet" onPress={() => go(-1)} style={styles.noGrow} /> : null}
          {last && slide?.id === 'summary' ? (
            <Button testID="recap-share" title="Share" loading={sharing} onPress={share} icon={<Share2 size={18} color={c.primaryText} />} />
          ) : last ? (
            <Button title="Done" onPress={close} />
          ) : (
            <Button testID="recap-next" title="Next" onPress={() => go(1)} />
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: spacing.lg },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bars: { flex: 1, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 3, borderRadius: 2 },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  message: { fontFamily: type.weight.semibold, fontSize: 17, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.md },
  noGrow: { flexGrow: 0 },
});
