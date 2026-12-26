import { HEALTH_TIPS } from '@/constants/healthTips';
import { differenceInCalendarDays } from '@/lib/dates';
import type { HealthTip } from '@/types/healthTip';

// Port of lib/services/health_tips_service.dart (static data, no network).

/** The same tip all day, changing daily by calendar day of the year (DST-safe). */
export function getTipOfTheDay(now: Date = new Date()): HealthTip {
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const dayOfYear = Math.max(0, differenceInCalendarDays(now, startOfYear));
  return HEALTH_TIPS[dayOfYear % HEALTH_TIPS.length];
}
