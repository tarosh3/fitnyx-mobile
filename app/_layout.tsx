import { RoamIndicator } from '@/src/features/roam/RoamIndicator';
import { RoamNotificationSync, RoamResume } from '@/src/features/roam/RoamNotificationSync';
// Register notification background handler at module level
import '@/src/lib/notificationBackgroundHandler';
// Defines the Roam background-location task at startup (required by the OS).
import '@/src/features/roam/tracking';

import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
const APP_VERSION = (Constants.expoConfig?.version ?? '0.0.0') as string;
if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    release: `fitnyx-mobile@${APP_VERSION}`,
    environment: __DEV__ ? 'development' : 'production',
    enabled: !__DEV__ || process.env.EXPO_PUBLIC_SENTRY_ENABLE_DEV === 'true',
    tracesSampleRate: 0.2,
    attachStacktrace: true,
    enableNative: true,
    enableAutoSessionTracking: true,
    sendDefaultPii: false,
    beforeSend(event, hint) {
      const err = hint?.originalException as Error | undefined;
      const msg = err?.message ?? '';
      if (msg.includes('Refresh Token Not Found')) return null;
      if (msg.includes('Network request failed')) return null;
      if (msg.includes('AbortError')) return null;
      return event;
    },
  });
}

import { Anton_400Regular } from '@expo-google-fonts/anton';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { Stack, router as appRouter, usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { BlurTargetView } from 'expo-blur';
import React, { useEffect, useRef } from 'react';
import { AppState, BackHandler, LogBox, Pressable, Text, View, StyleSheet } from 'react-native';

LogBox.ignoreLogs([
  'AuthApiError: Invalid Refresh Token',
  'Invalid Refresh Token: Refresh Token Not Found',
  'Refresh Token Not Found',
  // supabase-js console.errors every failed token-refresh attempt while
  // offline (it retries with backoff); expected offline, not an app error.
  'TypeError: Network request failed',
  'AuthRetryableFetchError',
]);

import { handleHomeBack } from '@/src/features/dashboard/homeTabs';
import { guardNavigation } from '@/src/lib/navigationGuard';
import { syncNightMode } from '@/src/lib/nightMode';
import { rescheduleAll as rescheduleAllReminders } from '@/src/lib/reminders';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { enableScreens } from 'react-native-screens';

// Set native screen background to black to prevent white flash during transitions
enableScreens(true);

// Drops a repeated push/back from a double tap, for every screen at once.
guardNavigation(appRouter);

import * as SystemUI from 'expo-system-ui';

import { AICoachChat } from '@/src/components/ai/AICoachChat';
import { AppGate } from '@/src/features/appConfig/AppGate';
import { UsageTracker } from '@/src/features/usage/UsageTracker';
import { SystemBars } from '@/src/components/ui/SystemBars';
import { BackendKeepAlive } from '@/src/components/BackendKeepAlive';
import { ActiveSessionIndicator } from '@/src/components/navigation/ActiveSessionIndicator';
import { BottomNav } from '@/src/components/navigation/BottomNav';
import { SyncManager } from '@/src/components/SyncManager';
import { AICoachProvider } from '@/src/providers/AICoachProvider';
import { AuthProvider } from '@/src/providers/AuthProvider';
import { QueryProvider } from '@/src/providers/QueryProvider';
import { ThemeProvider, useTheme } from '@/src/providers/ThemeProvider';
import { WorkoutProvider } from '@/src/providers/WorkoutProvider';
import { AnimatedSplash } from '@/src/screens/SplashScreen';
import { showToast, ToastProvider } from '@/src/features/workouts/ui/Toast';

SplashScreen.preventAutoHideAsync();

/**
 * Root render-error fallback. Deliberately standalone (hardcoded dark styling,
 * system font) so it renders even when providers/fonts themselves crashed.
 */
function RootErrorFallback({ resetError }: { resetError: () => void }) {
  return (
    <View style={errorStyles.wrap}>
      <Text style={errorStyles.title}>Something went wrong</Text>
      <Text style={errorStyles.subtitle}>An unexpected error occurred. Your data is safe.</Text>
      <Pressable onPress={resetError} style={errorStyles.button}>
        <Text style={errorStyles.buttonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const errorStyles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: '#050505',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  subtitle: { color: 'rgba(255,255,255,0.5)', fontSize: 13, textAlign: 'center' },
  button: {
    marginTop: 16,
    backgroundColor: '#5fc793',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
  buttonText: { color: '#050505', fontSize: 14, fontWeight: '800' },
});

function ThemedSystemBars() {
  const { theme } = useTheme();

  useEffect(() => {
    // Sync native window background with theme to prevent transition flashes
    const bgColor = theme === 'dark' ? '#0A0A0A' : '#F7F7F8';
    SystemUI.setBackgroundColorAsync(bgColor);
    return syncNightMode(theme);
  }, [theme]);

  return <SystemBars style={theme === 'dark' ? 'light' : 'dark'} />;
}

function RootLayout() {
  const navBlurTarget = useRef<View>(null);
  const pathname = usePathname();
  const router = useRouter();
  const [loaded, error] = useFonts({
    Anton_400Regular,
    PatrickHand: require('../assets/fonts/PatrickHand-Regular.ttf'),
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  const [showAnimated, setShowAnimated] = React.useState(true);

  useEffect(() => {
    if (error) {
      throw error;
    }
  }, [error]);

  const onLayoutRootView = React.useCallback(async () => {
    if (loaded) {
      // Hide the NATIVE splash as soon as the root view mounts
      await SplashScreen.hideAsync();
    }
  }, [loaded]);

  // The back handler is added once and reads the route through refs. Android
  // calls the newest handler first: re-adding this one on every route change
  // (deps [pathname, router]) put it ahead of screens' own handlers, so Back on
  // "Reset your password" left the screen instead of returning to Log in
  // (found on the Play build, 2026-12-21).
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    let currentCount = 0;

    const backAction = () => {
      const router = routerRef.current;
      const pathname = pathnameRef.current;
      // Back pops the stack; at the root of any other tab it goes to Home
      // (Android convention), and only Home asks for a second press to exit.
      if (router.canGoBack()) {
        router.back();
        return true;
      }
      if (pathname !== '/') {
        router.replace('/');
        return true;
      }

      if (handleHomeBack()) return true; // Feed → Today first

      // On Home with nothing to go back to: require double tap to exit
      setTimeout(() => {
        currentCount = 0;
      }, 2000); // 2 seconds threshold

      if (currentCount === 0) {
        currentCount = 1;
        showToast('Press back again to exit');
        return true; // prevent default behavior
      } else if (currentCount === 1) {
        BackHandler.exitApp();
        return true;
      }
      return false;
    };

    const backHandler = BackHandler.addEventListener(
      'hardwareBackPress',
      backAction
    );

    return () => backHandler.remove();
  }, []);

  useEffect(() => {
    rescheduleAllReminders().catch(() => {});
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') rescheduleAllReminders().catch(() => {});
    });
    return () => sub.remove();
  }, []);

  if (!loaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }} onLayout={onLayoutRootView}>
      <Sentry.ErrorBoundary fallback={({ resetError }) => <RootErrorFallback resetError={resetError} />}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <QueryProvider>
        <AuthProvider>
          <ThemeProvider defaultTheme="dark" storageKey="fitnyx-theme">
            <WorkoutProvider>
              <AICoachProvider>
                <View style={{ flex: 1 }}>
                  {/* First, so a screen with its own SystemBars (sign-in, recap) wins over it. */}
                  <ThemedSystemBars />
                  <RoamResume />
                  <BlurTargetView ref={navBlurTarget} style={{ flex: 1 }}>
                    <ToastProvider>
                      <ThemedStack />
                    </ToastProvider>
                  </BlurTargetView>
                  
                  {showAnimated && (
                    <View style={StyleSheet.absoluteFill}>
                      <AnimatedSplash
                        onAnimationComplete={() => setShowAnimated(false)}
                      />
                    </View>
                  )}

                  {!showAnimated && (
                    <>
                      <BackendKeepAlive />
                      <SyncManager />
                      <UsageTracker />
                      <RoamNotificationSync />
                      <BottomNav blurTarget={navBlurTarget} />
                      <ActiveSessionIndicator />
                      <RoamIndicator />
                      <AICoachChat />
                      {/* Last, so a forced update / maintenance screen covers everything. */}
                      <AppGate />
                    </>
                  )}
                </View>
              </AICoachProvider>
            </WorkoutProvider>
          </ThemeProvider>
        </AuthProvider>
      </QueryProvider>
      </SafeAreaProvider>
      </Sentry.ErrorBoundary>
    </GestureHandlerRootView>
  );
}

/** Reads current theme to set the Stack's native background dynamically */
function ThemedStack() {
  const { theme } = useTheme();
  const bg = theme === 'dark' ? '#0A0A0A' : '#F7F7F8';

  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', gestureEnabled: true, contentStyle: { backgroundColor: bg } }}>
      <Stack.Screen name="index" options={{ gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="login" options={{ gestureEnabled: false }} />
      <Stack.Screen name="signup" options={{ gestureEnabled: false }} />
      <Stack.Screen name="invite" options={{ gestureEnabled: false }} />
      <Stack.Screen name="access-expired" options={{ gestureEnabled: false }} />
      <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="dashboard/index" options={{ animation: 'fade' }} />
      <Stack.Screen name="exercises" options={{ animation: 'fade' }} />
      <Stack.Screen name="dashboard/stats" options={{ animation: 'fade' }} />
      <Stack.Screen name="dashboard/diet" />
      <Stack.Screen name="diet/index" />
      <Stack.Screen name="diet/meal/[index]" />
      <Stack.Screen name="diet/log" />
      <Stack.Screen name="diet/insights" />
      <Stack.Screen name="diet/setup" />
      <Stack.Screen name="workouts/index" options={{ animation: 'fade' }} />
      <Stack.Screen name="roam/index" options={{ animation: 'fade' }} />
      <Stack.Screen name="workouts/routine/[id]" />
      <Stack.Screen name="workouts/routine/edit" />
      <Stack.Screen name="workouts/session/[id]" />
      <Stack.Screen name="cardio/index" />
      <Stack.Screen name="cardio/live" options={{ gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="workouts/summary/[id]" options={{ gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="workouts/history/index" />
      <Stack.Screen name="workouts/history/[id]" />
      <Stack.Screen name="workouts/exercise/[uuid]" />
      <Stack.Screen name="workouts/programs/index" />
      <Stack.Screen name="workouts/programs/[id]" />
      <Stack.Screen name="workouts/select" />
      <Stack.Screen name="workouts/customize" />
      <Stack.Screen name="workouts/plans/[id]" />
      <Stack.Screen name="achievements" />
      <Stack.Screen name="trophies" />
      <Stack.Screen name="me" options={{ animation: 'fade' }} />
      <Stack.Screen name="profile" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="settings/coach-memory" />
      <Stack.Screen name="reminders" />
      <Stack.Screen name="water" />
      <Stack.Screen name="auth/callback" />
      <Stack.Screen name="update-password" />
      <Stack.Screen name="email-verified" />
      <Stack.Screen name="verification-failed" />
      <Stack.Screen name="privacy-policy" />
      <Stack.Screen name="terms-of-service" />
      <Stack.Screen name="delete-account" />
      <Stack.Screen name="+not-found" />
    </Stack>
  );
}

export default Sentry.wrap(RootLayout);
