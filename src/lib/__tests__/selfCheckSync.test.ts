import type { User } from '@supabase/supabase-js';

import { useAuthStore } from '@/stores/authStore';
import { useSelfCheckStore } from '@/stores/selfCheckStore';

import { clearSelfChecks, mergeSelfChecks } from '../selfCheckSync';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/notifications/service', () => ({ rescheduleSelfCheckReminder: jest.fn() }));

describe('mergeSelfChecks', () => {
  it('keeps the later "done", and uploads what the account lacks', () => {
    const local = {
      lastDone: { skin: '2026-10-20T09:00:00.000', oral: '2026-10-01T09:00:00.000' },
    };
    const cloud = [
      { guide_id: 'oral', last_done: '2026-10-10T08:00:00+00:00', history: [] },
      { guide_id: 'breast', last_done: '2026-09-30T07:00:00+00:00', history: [] },
    ];
    const merged = mergeSelfChecks(local, cloud);

    expect(merged.lastDone).toEqual({
      skin: '2026-10-20T09:00:00.000',
      oral: '2026-10-10T08:00:00+00:00',
      breast: '2026-09-30T07:00:00+00:00',
    });
    expect(merged.history?.oral).toEqual([
      { date: '2026-10-10T08:00:00+00:00', changed: false },
      { date: '2026-10-01T09:00:00.000', changed: false },
    ]);
    // The guest's skin check is new to the account, and so is the earlier oral check.
    expect(merged.upload.map((row) => row.guide_id).sort()).toEqual(['oral', 'skin']);
  });

  it('joins histories, keeping a noted change', () => {
    const local = {
      lastDone: { skin: '2026-10-20T09:00:00.000' },
      history: { skin: [{ date: '2026-10-20T09:00:00.000', changed: true }] },
    };
    const cloud = [
      {
        guide_id: 'skin',
        last_done: '2026-10-20T09:00:00.000',
        history: [
          { date: '2026-10-20T09:00:00.000', changed: false },
          { date: '2026-09-20T09:00:00.000', changed: false },
        ],
      },
    ];
    const merged = mergeSelfChecks(local, cloud);
    expect(merged.history?.skin).toEqual([
      { date: '2026-10-20T09:00:00.000', changed: true },
      { date: '2026-09-20T09:00:00.000', changed: false },
    ]);
    // Uploads the row even though last_done and history length matched, because `changed` flipped true.
    expect(merged.upload.map((row) => row.guide_id)).toEqual(['skin']);
  });
});

describe('self-check storage on the phone', () => {
  const written = () => {
    const raw = localStorage.getItem('self-checks');
    return raw ? JSON.parse(raw).state : null;
  };

  it('keeps history off the phone while signed in', () => {
    useAuthStore.setState({ user: { id: 'u1' } as User });
    useSelfCheckStore.getState().markDone('skin', new Date(2026, 9, 25, 9, 0));
    expect(written()).not.toHaveProperty('lastDone');

    useAuthStore.setState({ user: null });
    useSelfCheckStore.getState().markDone('oral', new Date(2026, 9, 26, 9, 0));
    expect(written()).toHaveProperty('lastDone.oral');
  });

  it('clears followed cancers and risk answers on sign-out', () => {
    useSelfCheckStore.getState().setFollowed(['liver', 'thyroid']);
    useSelfCheckStore.getState().setAnswer('hepatitis', 'hepatitis-b');
    clearSelfChecks();
    expect(useSelfCheckStore.getState()).toMatchObject({
      followed: null,
      answers: {},
      ownerId: null,
    });
  });

  it('keeps history and drops saved guides when the stored version changes', () => {
    const migrate = useSelfCheckStore.persist.getOptions().migrate!;
    const old = {
      lastDone: { skin: '2026-10-01T09:00:00' },
      history: { skin: [{ date: '2026-10-01T09:00:00', changed: false }] },
      savedGuides: ['skin'],
      followed: ['thyroid'],
      answers: { hepatitis: 'yes' },
    };
    const fromThree = migrate({ ...old, answers: { hepatitis: 'yes', heavySmoker: 'no' } }, 3);
    expect(fromThree).toMatchObject({ history: old.history, followed: ['thyroid'] });
    expect((fromThree as { answers: object }).answers).toEqual({ heavySmoker: 'no' });
    expect(migrate(old, 2)).toMatchObject({
      lastDone: old.lastDone,
      history: old.history,
      followed: null,
      answers: {},
    });
    expect(migrate(old, 4)).not.toHaveProperty('savedGuides');
  });
});
