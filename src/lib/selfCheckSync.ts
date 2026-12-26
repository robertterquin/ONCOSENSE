import { fetchSelfCheckProgress, saveSelfCheckProgress, type SelfCheckRow } from '@/api/selfChecks';
import { useAuthStore } from '@/stores/authStore';
import { useSelfCheckStore } from '@/stores/selfCheckStore';
import { showToast } from '@/stores/toastStore';

import { parseDbTimestamp } from './dates';
import { historyFor, mergeHistory, type CheckEntry } from './selfCheck';
import { rescheduleSelfCheckReminder } from './notifications/service';

// Signed in, self-check history lives in the account: loaded at sign-in,
// saved on every change, and cleared from the phone at sign-out (the store doesn't write
// them to disk while signed in). Guests keep them on the phone; they're uploaded when
// the guest signs in.

type Progress = {
  lastDone: Record<string, string>;
  history?: Record<string, CheckEntry[]>;
};

const time = (value: string | undefined | null) => (value ? parseDbTimestamp(value).getTime() : 0);

const rowFor = (progress: Progress, guideId: string): SelfCheckRow => ({
  guide_id: guideId,
  last_done: progress.lastDone[guideId] ?? null,
  history: historyFor({ ...progress, snoozedUntil: null }, guideId),
});

/**
 * The phone's and the account's self-checks combined: the later "done" wins and histories
 * are joined. `upload` holds the rows the account is missing.
 */
export function mergeSelfChecks(
  local: Progress,
  cloud: SelfCheckRow[],
): Progress & { upload: SelfCheckRow[] } {
  const lastDone = { ...local.lastDone };
  const localState = { ...local, snoozedUntil: null };
  const history: Record<string, CheckEntry[]> = {};
  const allLocalIds = new Set([...Object.keys(lastDone), ...Object.keys(local.history ?? {})]);
  for (const id of allLocalIds) {
    history[id] = historyFor(localState, id);
    if (!lastDone[id] && history[id][0]?.date) lastDone[id] = history[id][0].date;
  }
  // A row from before the history column counts its last check as its only entry.
  const cloudHistory = (row: SelfCheckRow): CheckEntry[] =>
    row.history?.length
      ? row.history
      : row.last_done
        ? [{ date: row.last_done, changed: false }]
        : [];
  const sameHistory = (a: CheckEntry[], b: CheckEntry[]) =>
    a.length === b.length &&
    a.every((entry, i) => time(entry.date) === time(b[i].date) && entry.changed === b[i].changed);
  for (const row of cloud) {
    if (row.last_done && time(row.last_done) > time(lastDone[row.guide_id])) {
      lastDone[row.guide_id] = row.last_done;
    }
    history[row.guide_id] = mergeHistory(history[row.guide_id] ?? [], cloudHistory(row));
  }
  const merged = { lastDone, history };
  const upload = Object.keys(lastDone)
    .map((id) => rowFor(merged, id))
    .filter((row) => {
      const current = cloud.find((c) => c.guide_id === row.guide_id);
      return (
        !current ||
        time(current.last_done) !== time(row.last_done) ||
        !sameHistory(cloudHistory(current), row.history)
      );
    });
  return { ...merged, upload };
}

let applying = false;
const apply = (
  state: Partial<
    Progress & {
      snoozedUntil: null;
      ownerId: string | null;
      followed: string[] | null;
      answers: Record<string, never>;
    }
  >,
) => {
  applying = true;
  useSelfCheckStore.setState(state);
  applying = false;
};

/** At sign-in (and launch while signed in): load the account's self-checks. */
export async function syncSelfChecks(): Promise<void> {
  const userId = useAuthStore.getState().user?.id ?? null;
  if (!userId) return;
  const current = useSelfCheckStore.getState();
  // Switching accounts on the same phone resets history, followed cancers and risk answers.
  if (current.ownerId && current.ownerId !== userId) {
    apply({
      lastDone: {},
      history: {},
      snoozedUntil: null,
      followed: null,
      answers: {},
      ownerId: userId,
    });
  } else if (current.ownerId !== userId) {
    apply({ ownerId: userId });
  }
  try {
    const cloud = await fetchSelfCheckProgress();
    if (!cloud) return;
    // Account signed out or switched while the fetch was in flight: discard stale results.
    if (useAuthStore.getState().user?.id !== userId) return;
    const { upload, ...merged } = mergeSelfChecks(useSelfCheckStore.getState(), cloud);
    apply(merged);
    if (useAuthStore.getState().user?.id !== userId) return;
    await saveSelfCheckProgress(upload);
    void rescheduleSelfCheckReminder();
  } catch {
    if (useAuthStore.getState().user?.id !== userId) return;
    showToast("Couldn't load your self-checks. Check your connection.", 'error');
  }
}

/** At sign-out: the account's history and followed choices leave the phone. */
export function clearSelfChecks(): void {
  apply({
    lastDone: {},
    history: {},
    snoozedUntil: null,
    ownerId: null,
    followed: null,
    answers: {},
  });
}

/** Saves each change to the account while signed in. Returns a cleanup function. */
export function startSelfCheckSync(): () => void {
  return useSelfCheckStore.subscribe((state, previous) => {
    if (applying || !useAuthStore.getState().user) return;
    const changed = Object.keys(state.lastDone)
      .filter(
        (id) =>
          state.lastDone[id] !== previous.lastDone[id] ||
          state.history?.[id] !== previous.history?.[id],
      )
      .map((id) => rowFor(state, id));
    saveSelfCheckProgress(changed).catch(() =>
      showToast("Couldn't save to your account. Check your connection.", 'error'),
    );
  });
}
