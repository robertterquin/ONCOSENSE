import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * The current time, updated every `intervalMs` and immediately when the app returns to
 * the foreground (so waking overnight never leaves Today stuck on yesterday).
 */
export function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date());
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [intervalMs]);
  return now;
}
