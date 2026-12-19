import { Appearance, AppState, Platform, TurboModuleRegistry, type TurboModule } from 'react-native';

import type { ThemeMode } from '@/src/theme/colors';

interface NativeAppearance extends TurboModule {
  getColorScheme(): string | null;
}

const CHECKS_MS = [250, 1000, 3000];

/**
 * Makes Android's own light/dark mode follow the app's theme. React Native draws each
 * Modal's navigation bar in that mode, so a light phone put a white bar under dark sheets.
 *
 * A call made just before the first frame is usually dropped (7 of 8 cold starts on
 * Android 16), and repeating the same value does nothing. So read back what Android
 * really uses, and set it again from scratch if it was lost. `Appearance.getColorScheme()`
 * can't be used for that: it returns the value we asked for.
 */
export function syncNightMode(theme: ThemeMode): () => void {
  if (Platform.OS !== 'android') return () => undefined;

  const native = TurboModuleRegistry.get<NativeAppearance>('Appearance');
  const check = () => {
    if (!native || native.getColorScheme() === theme) return;
    Appearance.setColorScheme('unspecified');
    Appearance.setColorScheme(theme);
  };

  Appearance.setColorScheme(theme);
  const timers = CHECKS_MS.map((ms) => setTimeout(check, ms));
  const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
  return () => {
    timers.forEach(clearTimeout);
    sub.remove();
  };
}
