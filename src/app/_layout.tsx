import {
  Lexend_400Regular,
  Lexend_600SemiBold,
  Lexend_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/lexend';
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold';
import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { ToastHost } from '@/components/ui';
import { focusFromMetadata } from '@/lib/focus';
import { clearHabits, startHabitSync, syncHabits } from '@/lib/habitSync';
import {
  clearAccountNotifications,
  initializeNotifications,
  startNotificationListeners,
} from '@/lib/notifications/service';
import { queryClient } from '@/lib/queryClient';
import { clearSelfChecks, startSelfCheckSync, syncSelfChecks } from '@/lib/selfCheckSync';
import { startAuthListener, useAuthStore, useUserId } from '@/stores/authStore';
import { useCommunityStore } from '@/stores/communityStore';
import { useHabitsStore } from '@/stores/habitsStore';
import { useSelfCheckStore } from '@/stores/selfCheckStore';
import { useDesign } from '@/theme/useTheme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const SHEETS = [
  'journey/check-in',
  'journey/appointment',
  'journey/treatment',
  'journey/cancer',
  'community/ask',
  'profile/edit',
  'profile/password',
];

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Lexend_400Regular,
    Lexend_600SemiBold,
    Lexend_800ExtraBold,
    Figtree_800ExtraBold,
  });
  const sessionRestored = useAuthStore((state) => state.isRestored);
  const userId = useUserId();
  const { isDark, palette } = useDesign();
  // shortcut: read once at launch, so changing Reduce Motion applies after a restart; fine for a setting people rarely toggle.
  const reduceMotion = useReducedMotion();
  const ready = (fontsLoaded || !!fontError) && sessionRestored;

  useEffect(() => startAuthListener(), []);
  useEffect(() => startSelfCheckSync(), []);
  useEffect(() => startHabitSync(), []);

  // Self-checks, habits, community prefs and reminders follow the account: load them at
  // sign-in, and wipe all previous-user state on sign-out, account switch, or an expired
  // session detected at launch.
  const previousUserId = useRef<string | null>(null);
  useEffect(() => {
    if (!sessionRestored) return;
    const prev = previousUserId.current;
    const wipeLocalAccountState = () => {
      clearSelfChecks();
      clearHabits();
      useCommunityStore.getState().reset();
      void clearAccountNotifications();
      queryClient.clear();
    };

    if (userId) {
      if (prev && prev !== userId) {
        wipeLocalAccountState();
      }
      void syncSelfChecks();
      void syncHabits();
    } else if (
      prev !== null ||
      useSelfCheckStore.getState().ownerId !== null ||
      useHabitsStore.getState().ownerId !== null
    ) {
      wipeLocalAccountState();
    }
    previousUserId.current = userId;
  }, [sessionRestored, userId]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(palette.ground).catch(() => undefined);
  }, [palette.ground]);

  // Web: the browser's 1px focus ring is hard to see, so keyboard focus gets a two-tone
  // ring (surface inside, action outside) that shows on light, dark and the violet panel.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const style = document.createElement('style');
    style.textContent = `:focus-visible { outline: none !important; box-shadow: 0 0 0 2px ${palette.surface}, 0 0 0 5px ${palette.action} !important; }`;
    document.head.append(style);
    return () => style.remove();
  }, [palette]);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  // After the navigator is mounted, so a tapped notification can open its screen.
  useEffect(() => (ready ? startNotificationListeners() : undefined), [ready]);

  // Set up reminders for signed-in users once they've answered "What brings you here?",
  // so the first permission prompt offers the right reminders (redesign Phase 6).
  const hasFocus = useAuthStore((state) => focusFromMetadata(state.user) !== null);
  useEffect(() => {
    if (ready && userId && hasFocus) initializeNotifications();
  }, [ready, userId, hasFocus]);

  const baseTheme = isDark ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: { ...baseTheme.colors, background: palette.ground, card: palette.surface },
  };

  // Keep the native splash screen (the ribbon on violet) until fonts and the session are ready.
  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <View style={{ flex: 1, backgroundColor: palette.ground }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {/* The navigator's own colours match the app's, so nothing light shows between screens. */}
        <ThemeProvider value={navigationTheme}>
          <Stack
            screenOptions={{
              headerShown: false,
              animation: reduceMotion ? 'fade' : 'default',
            }}>
            {/* Forms slide up as sheets (swipe down to cancel), like adding an event in Calendar. */}
            {SHEETS.map((name) => (
              <Stack.Screen key={name} name={name} options={{ presentation: 'modal' }} />
            ))}
          </Stack>
        </ThemeProvider>
        <ToastHost />
      </View>
    </QueryClientProvider>
  );
}
