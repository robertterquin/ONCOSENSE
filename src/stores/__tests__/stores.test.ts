import type { Session, User } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

import { startAuthListener, useAuthStore } from '../authStore';
import { useCommunityStore } from '../communityStore';
import { useSelfCheckStore } from '../selfCheckStore';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(),
      signOut: jest.fn(),
    },
  },
}));

describe('auth store', () => {
  const fakeSession = { user: { id: 'user-a' } as User } as Session;
  const authMock = supabase.auth as unknown as {
    getSession: jest.Mock;
    onAuthStateChange: jest.Mock;
    signOut: jest.Mock;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      session: null,
      user: null,
      isRestored: false,
      rememberMe: false,
      isGuest: false,
    });
    authMock.signOut.mockResolvedValue({ error: null });
    authMock.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: jest.fn() } },
    });
  });

  it('drops an unremembered session locally at launch instead of restoring it', async () => {
    authMock.getSession.mockResolvedValue({ data: { session: fakeSession } });
    const stop = startAuthListener();
    await Promise.resolve();
    expect(useAuthStore.getState()).toMatchObject({
      session: null,
      user: null,
      isRestored: true,
    });
    expect(authMock.signOut).toHaveBeenCalledWith({ scope: 'local' });
    stop();
  });

  it('restores a remembered session at launch', async () => {
    useAuthStore.setState({ rememberMe: true });
    authMock.getSession.mockResolvedValue({ data: { session: fakeSession } });
    const stop = startAuthListener();
    await Promise.resolve();
    expect(useAuthStore.getState()).toMatchObject({
      session: fakeSession,
      user: fakeSession.user,
      isRestored: true,
    });
    expect(authMock.signOut).not.toHaveBeenCalled();
    stop();
  });

  it('still marks the store restored if getSession rejects', async () => {
    authMock.getSession.mockRejectedValue(new Error('storage failed'));
    const stop = startAuthListener();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(useAuthStore.getState()).toMatchObject({
      session: null,
      user: null,
      isRestored: true,
    });
    stop();
  });

  it('clears live session and user in clear() and continueAsGuest()', () => {
    useAuthStore.setState({ session: fakeSession, user: fakeSession.user, rememberMe: true });
    useAuthStore.getState().continueAsGuest();
    expect(useAuthStore.getState()).toMatchObject({ session: null, user: null, isGuest: true });

    useAuthStore.setState({ session: fakeSession, user: fakeSession.user, rememberMe: true });
    useAuthStore.getState().clear();
    expect(useAuthStore.getState()).toMatchObject({
      session: null,
      user: null,
      rememberMe: false,
      isGuest: false,
    });
  });
});

describe('self-check store', () => {
  beforeEach(() => useSelfCheckStore.setState({ lastDone: {}, history: {}, snoozedUntil: null }));

  it('snoozes until the start of tomorrow, and marking a check done clears the snooze', () => {
    const { snoozeUntilTomorrow, markDone } = useSelfCheckStore.getState();
    snoozeUntilTomorrow(new Date(2026, 9, 24, 21, 30));
    expect(useSelfCheckStore.getState().snoozedUntil).toBe('2026-10-25T00:00:00.000');

    markDone('skin', new Date(2026, 9, 25, 9, 5));
    expect(useSelfCheckStore.getState()).toMatchObject({
      lastDone: { skin: '2026-10-25T09:05:00.000' },
      snoozedUntil: null,
    });
  });

  it('keeps each check, newest first, with whether a change was noted', () => {
    const { markDone } = useSelfCheckStore.getState();
    markDone('skin', new Date(2026, 8, 25, 9, 0));
    markDone('skin', new Date(2026, 9, 25, 9, 0), true);
    expect(useSelfCheckStore.getState().history?.skin).toEqual([
      { date: '2026-10-25T09:00:00.000', changed: true },
      { date: '2026-09-25T09:00:00.000', changed: false },
    ]);
  });

  it('keeps the newest date in lastDone when recording an older backdated test', () => {
    const { markDone } = useSelfCheckStore.getState();
    markDone('screening:mammogram', new Date(2026, 9, 25, 9, 0));
    markDone('screening:mammogram', new Date(2025, 9, 25, 9, 0));
    expect(useSelfCheckStore.getState().lastDone['screening:mammogram']).toBe(
      '2026-10-25T09:00:00.000',
    );
  });
});

describe('community store', () => {
  it('posts anonymously by default and resets on sign-out', () => {
    expect(useCommunityStore.getState().anonymousByDefault).toBe(true);
    useCommunityStore.getState().setAnonymousByDefault(false);
    expect(useCommunityStore.getState().anonymousByDefault).toBe(false);
    useCommunityStore.getState().reset();
    expect(useCommunityStore.getState().anonymousByDefault).toBe(true);
  });
});
