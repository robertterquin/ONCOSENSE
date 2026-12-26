import type { User } from '@supabase/supabase-js';

import { useAuthStore } from '../authStore';
import { toDayKey, useHabitsStore } from '../habitsStore';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/haptics', () => ({
  haptics: {
    selection: jest.fn(),
    lightImpact: jest.fn(),
    mediumImpact: jest.fn(),
    success: jest.fn(),
    warning: jest.fn(),
  },
}));

describe('habitsStore', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null });
    useHabitsStore.setState({ completedByDate: {}, chosenHabits: null, smoker: null, ownerId: null });
    jest.clearAllMocks();
  });

  it('toggles a habit as done and updates completedByDate', () => {
    const habitId = 'habit-1';
    const today = new Date(2026, 9, 28);
    const key = toDayKey(today);

    expect(useHabitsStore.getState().isDone(habitId, today)).toBe(false);
    expect(useHabitsStore.getState().completedByDate[key] ?? []).toEqual([]);

    // Toggle on
    const result = useHabitsStore.getState().toggleDone(habitId, today);
    expect(result).toBe(true);
    expect(useHabitsStore.getState().isDone(habitId, today)).toBe(true);
    expect(useHabitsStore.getState().completedByDate[key]).toEqual([habitId]);

    // Toggle off
    const result2 = useHabitsStore.getState().toggleDone(habitId, today);
    expect(result2).toBe(false);
    expect(useHabitsStore.getState().isDone(habitId, today)).toBe(false);
    expect(useHabitsStore.getState().completedByDate[key]).toEqual([]);
  });

  it('keeps a once-only habit done on later days, and clears it from every day', () => {
    useHabitsStore.setState({ completedByDate: { '2026-10-01': ['hpv'], '2026-10-02': ['a'] } });
    expect(useHabitsStore.getState().isDoneEver('hpv')).toBe(true);
    useHabitsStore.getState().toggleOnce('hpv');
    expect(useHabitsStore.getState().isDoneEver('hpv')).toBe(false);
    expect(useHabitsStore.getState().completedByDate['2026-10-02']).toEqual(['a']);
    useHabitsStore.getState().toggleOnce('hpv');
    expect(useHabitsStore.getState().isDone('hpv')).toBe(true);
  });

  it('keeps completions off disk while signed in, and persists them for guests', () => {
    const written = () => {
      const raw = localStorage.getItem('prevention-habits');
      return raw ? JSON.parse(raw).state : null;
    };

    useAuthStore.setState({ user: { id: 'u1' } as User });
    useHabitsStore.getState().toggleDone('h1', new Date(2026, 9, 28));
    expect(written()).not.toHaveProperty('completedByDate');

    useAuthStore.setState({ user: null });
    useHabitsStore.getState().toggleDone('h2', new Date(2026, 9, 29));
    expect(written()).toHaveProperty('completedByDate.2026-10-29');
  });
});
