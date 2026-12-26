import * as WebBrowser from 'expo-web-browser';
import { Appearance, Linking } from 'react-native';

import { useThemeStore } from '@/stores/themeStore';
import { showToast } from '@/stores/toastStore';
import { darkPalette, lightPalette } from '@/theme/palette';

const SCHEME_RE = /^[a-zA-Z][a-zA-Z\d+\-.]*:/;

/**
 * Validates and normalizes an external web URL. Adds `https://` to bare domains
 * (e.g. `www.philcancer.org.ph`) and rejects non-HTTP(S) schemes like `javascript:` or `file:`.
 */
export function normalizeWebUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  const hasScheme = SCHEME_RE.test(trimmed);
  if (!hasScheme && trimmed.startsWith('//')) return null;

  try {
    const parsed = new URL(hasScheme ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!hasScheme && !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Extracts the first dialable phone number from directory strings like
 * `(02) 8508-7777 / 8508-7778` or `(02) 8554-8400 loc. 2045`. Returns `null` when
 * fewer than 3 digits remain so `tel:` is never opened empty.
 */
export function normalizeDialNumber(phone: string): string | null {
  const primary = (phone.split(/[/;,]|\b(?:loc\.?|ext\.?|local)\b/i)[0] ?? '').trim();
  const hasPlus = primary.startsWith('+');
  const digits = primary.replace(/\D/g, '');
  if (digits.length < 3) return null;
  return hasPlus ? `+${digits}` : digits;
}

function browserPalette() {
  const mode = useThemeStore.getState().mode;
  const isDark = mode === 'dark' || (mode === 'system' && Appearance.getColorScheme() === 'dark');
  return isDark ? darkPalette : lightPalette;
}

/** Opens a web page in the in-app browser. */
export async function openWebPage(url: string, failureMessage = 'Could not open link') {
  const normalized = normalizeWebUrl(url);
  if (!normalized) {
    showToast(failureMessage, 'error');
    return;
  }
  const palette = browserPalette();
  try {
    await WebBrowser.openBrowserAsync(normalized, {
      controlsColor: palette.action,
      toolbarColor: palette.surface,
    });
  } catch {
    showToast(failureMessage, 'error');
  }
}

/** Starts a phone call (shows a message where calling isn't possible). */
export async function callPhone(phone: string) {
  const dial = normalizeDialNumber(phone);
  if (!dial) {
    showToast("Couldn't start the call", 'error');
    return;
  }
  try {
    await Linking.openURL(`tel:${dial}`);
  } catch {
    showToast("Couldn't start the call", 'error');
  }
}
