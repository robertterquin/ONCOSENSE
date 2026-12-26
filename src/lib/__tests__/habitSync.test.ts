import type { User } from '@supabase/supabase-js';

import { fetchHabitCompletions, insertHabitCompletion } from '@/api/habits';
import { useAuthStore } from '@/stores/authStore';
import { useHabitsStore } from '@/stores/habitsStore';

import { clearHabits, mergeHabits, syncHabits } from '../habitSync';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/haptics', () => ({ haptics: {} }));
jest.mock('@/api/habits', () => ({
  fetchHabitCompletions: jest.fn(),
  insertHabitCompletion: jest.fn(),
  deleteHabitCompletion: jest.fn(),
}));

describe('mergeHabits', () => {
  it('merges local and cloud completions seamlessly without duplicates', () => {
    const local = {
      '2026-10-28': ['habit-1', 'habit-2'],
    };
    const cloud = [
      { habit_id: 'habit-2', completed_date: '2026-10-28' },
      { habit_id: 'habit-3', completed_date: '2026-10-28' },
      { habit_id: 'habit-4', completed_date: '2026-10-27' },
    ];

    const { mergedCompleted, toUploadCompletions } = mergeHabits(local, cloud);

    // 2026-10-28 should contain habit-1, habit-2, habit-3
    expect(mergedCompleted['2026-10-28']).toEqual(
      expect.arrayContaining(['habit-1', 'habit-2', 'habit-3']),
    );
    expect(mergedCompleted['2026-10-28']).toHaveLength(3);

    // 2026-10-27 should contain habit-4
    expect(mergedCompleted['2026-10-27']).toEqual(['habit-4']);

    // Only habit-1 was missing from cloud for 2026-10-28
    expect(toUploadCompletions).toEqual([{ habitId: 'habit-1', date: '2026-10-28' }]);
  });
});

describe('habitSync account boundaries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ user: null });
    useHabitsStore.setState({
      ownerId: null,
      completedByDate: {},
      chosenHabits: null,
      smoker: null,
    });
  });

  it('clears smoking status, chosen habits, completions and ownerId on sign-out', () => {
    useAuthStore.setState({ user: { id: 'user-a' } as User });
    useHabitsStore.getState().setSmoker('yes');
    useHabitsStore.getState().setChosenHabits(['h1']);
    useHabitsStore.setState({ completedByDate: { '2026-10-28': ['h1'] } });

    clearHabits();
    expect(useHabitsStore.getState()).toMatchObject({
      ownerId: null,
      completedByDate: {},
      chosenHabits: null,
      smoker: null,
    });
  });

  it('discards an in-flight sync if the user signs out before it resolves', async () => {
    useAuthStore.setState({ user: { id: 'user-a' } as User });
    jest.mocked(fetchHabitCompletions).mockImplementation(async () => {
      // User signs out while fetch is in flight.
      useAuthStore.setState({ user: null });
      return [{ habit_id: 'secret', completed_date: '2026-10-28' }];
    });

    await syncHabits();
    expect(useHabitsStore.getState().completedByDate).toEqual({});
    expect(insertHabitCompletion).not.toHaveBeenCalled();
  });
});
