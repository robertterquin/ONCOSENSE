import {
  deleteHabitCompletion,
  fetchHabitCompletions,
  insertHabitCompletion,
  type HabitCompletionRow,
} from '@/api/habits';
import type { Smoker } from '@/lib/habits';
import { useAuthStore } from '@/stores/authStore';
import { useHabitsStore } from '@/stores/habitsStore';
import { showToast } from '@/stores/toastStore';

let applying = false;

const apply = (
  state: Partial<{
    ownerId: string | null;
    completedByDate: Record<string, string[]>;
    chosenHabits: string[] | null;
    smoker: Smoker | null;
  }>,
) => {
  applying = true;
  useHabitsStore.setState(state);
  applying = false;
};

/** Merges cloud completions with the local habits store. */
export function mergeHabits(
  localCompleted: Record<string, string[]>,
  cloudCompletions: HabitCompletionRow[],
) {
  // Merge completed by date
  const mergedCompleted: Record<string, string[]> = { ...localCompleted };
  const toUploadCompletions: { habitId: string; date: string }[] = [];

  // Add cloud items into merged map
  for (const c of cloudCompletions) {
    const list = mergedCompleted[c.completed_date] ?? [];
    if (!list.includes(c.habit_id)) {
      mergedCompleted[c.completed_date] = [...list, c.habit_id];
    }
  }

  // Find local items missing from cloud that should be uploaded
  for (const [date, habits] of Object.entries(localCompleted)) {
    for (const habitId of habits) {
      const inCloud = cloudCompletions.some(
        (c) => c.completed_date === date && c.habit_id === habitId,
      );
      if (!inCloud) {
        toUploadCompletions.push({ habitId, date });
      }
    }
  }

  return { mergedCompleted, toUploadCompletions };
}

/** Synchronize habits with the user account on sign-in / app launch while signed in. */
export async function syncHabits(): Promise<void> {
  const userId = useAuthStore.getState().user?.id ?? null;
  if (!userId) return;

  const current = useHabitsStore.getState();
  // Switching accounts on the same phone drops the previous user's completions, picks and smoking status.
  if (current.ownerId && current.ownerId !== userId) {
    apply({ completedByDate: {}, chosenHabits: null, smoker: null, ownerId: userId });
  } else if (current.ownerId !== userId) {
    apply({ ownerId: userId });
  }

  try {
    const cloudCompletions = await fetchHabitCompletions();
    if (!cloudCompletions) return;
    // Account signed out or switched while the fetch was in flight: discard stale results.
    if (useAuthStore.getState().user?.id !== userId) return;

    const { mergedCompleted, toUploadCompletions } = mergeHabits(
      useHabitsStore.getState().completedByDate,
      cloudCompletions,
    );
    apply({ completedByDate: mergedCompleted });

    // Upload any offline / guest items to cloud
    if (useAuthStore.getState().user?.id !== userId) return;
    await Promise.all(
      toUploadCompletions.map((item) => insertHabitCompletion(item.habitId, item.date)),
    );
  } catch (error) {
    console.warn('syncHabits error:', error);
  }
}

/** Clear habits state when signing out or switching accounts. */
export function clearHabits(): void {
  apply({ completedByDate: {}, chosenHabits: null, smoker: null, ownerId: null });
}

/** Subscribe to habit changes while signed in to keep cloud in sync. Returns cleanup unsubscribe. */
export function startHabitSync(): () => void {
  return useHabitsStore.subscribe((state, previous) => {
    if (applying || !useAuthStore.getState().user) return;

    // Detect completions added or removed
    const allDates = new Set([
      ...Object.keys(state.completedByDate),
      ...Object.keys(previous.completedByDate),
    ]);

    for (const date of allDates) {
      const currentList = state.completedByDate[date] ?? [];
      const previousList = previous.completedByDate[date] ?? [];

      // Added
      const added = currentList.filter((id) => !previousList.includes(id));
      for (const id of added) {
        insertHabitCompletion(id, date).catch(() =>
          showToast("Couldn't save habit. Check your connection.", 'error'),
        );
      }

      // Removed
      const removed = previousList.filter((id) => !currentList.includes(id));
      for (const id of removed) {
        deleteHabitCompletion(id, date).catch(() =>
          showToast("Couldn't update habit. Check your connection.", 'error'),
        );
      }
    }
  });
}
