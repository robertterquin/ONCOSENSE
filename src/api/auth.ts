import type { User } from '@supabase/supabase-js';

import { parseDbTimestamp, toDbTimestamp } from '@/lib/dates';
import { supabase } from '@/lib/supabase';

import { ApiError } from './errors';

/** Auth errors are shown to the user as-is (e.g. "Invalid login credentials"), like Flutter. */
function throwIfAuthError(error: { message: string } | null): void {
  if (error) throw new ApiError(error.message, error);
}

// Port of the auth parts of lib/services/supabase_service.dart. "Remember me" lives
// in src/stores/authStore.ts.

/** Profile fields kept in Supabase user metadata (same keys as the Flutter app). */
export type ProfileMetadata = {
  name?: string;
  full_name?: string;
  age?: number | null;
  gender?: string | null;
  profile_picture_url?: string | null;
};

export async function signUp(email: string, password: string, metadata: ProfileMetadata) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: metadata },
  });
  throwIfAuthError(error);
  return data;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  throwIfAuthError(error);
  return data;
}

export async function signOut(scope?: 'global' | 'local' | 'others'): Promise<void> {
  const { error } = await supabase.auth.signOut(scope ? { scope } : undefined);
  throwIfAuthError(error);
}

export async function resetPassword(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  throwIfAuthError(error);
}

export async function updateProfile(metadata: Record<string, unknown>): Promise<User> {
  const { data, error } = await supabase.auth.updateUser({ data: metadata });
  throwIfAuthError(error);
  return data.user!;
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  throwIfAuthError(error);
}

/** Stores journey setup in user metadata so it follows the user across devices. */
export async function saveJourneySetupStatus(setup: {
  journeyStarted: boolean;
  /** "What brings you here?" (`lib/focus.ts`). */
  focus?: string;
  diagnosisDate?: Date | null;
  cancerFreeDate?: Date | null;
  cancerTypeId?: string | null;
}): Promise<void> {
  await updateProfile({
    journey_started: setup.journeyStarted,
    ...(setup.focus !== undefined && { journey_focus: setup.focus }),
    ...(setup.diagnosisDate !== undefined && {
      diagnosis_date: setup.diagnosisDate ? toDbTimestamp(setup.diagnosisDate) : null,
    }),
    ...(setup.cancerFreeDate !== undefined && {
      cancer_free_date: setup.cancerFreeDate ? toDbTimestamp(setup.cancerFreeDate) : null,
    }),
    ...(setup.cancerTypeId !== undefined && { cancer_type_id: setup.cancerTypeId }),
  });
}

// ---- Reading user metadata ----

function metadataString(user: User | null, key: string): string | null {
  const value = user?.user_metadata?.[key];
  return typeof value === 'string' && value ? value : null;
}

function metadataDate(user: User | null, key: string): Date | null {
  const value = metadataString(user, key);
  if (!value) return null;
  try {
    return parseDbTimestamp(value);
  } catch {
    return null;
  }
}

export function userDisplayName(user: User | null): string {
  if (!user) return 'Guest';
  return metadataString(user, 'full_name') ?? user.email?.split('@')[0] ?? 'User';
}

/** Name used when posting to the forum (`full_name`, then `name`). */
export function userForumName(user: User | null): string | null {
  return metadataString(user, 'full_name') ?? metadataString(user, 'name');
}

/** "Male", "Female", "Non-binary", "Other", "Prefer not to say", or null. */
export function userGender(user: User | null): string | null {
  return metadataString(user, 'gender');
}

export function userAge(user: User | null): number | null {
  const value = user?.user_metadata?.age;
  return typeof value === 'number' && value > 0 ? value : null;
}

/** "Which cancer?": a `cancer_types` id, `'none'` for "I'd rather not say", or null if not asked. */
export function userCancerTypeId(user: User | null): string | null {
  return metadataString(user, 'cancer_type_id');
}

export function userProfilePictureUrl(user: User | null): string | null {
  return metadataString(user, 'profile_picture_url');
}

export function hasCompletedJourneySetup(user: User | null): boolean {
  return user?.user_metadata?.journey_started === true;
}

export function diagnosisDateFromMetadata(user: User | null): Date | null {
  return metadataDate(user, 'diagnosis_date');
}

export function cancerFreeDateFromMetadata(user: User | null): Date | null {
  return metadataDate(user, 'cancer_free_date');
}

/**
 * Permanently deletes the account through the `delete-account` Edge Function
 * (supabase/functions/delete-account). The Flutter app only cleared local data.
 */
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    const context = (error as { context?: { status?: number; json?: () => Promise<unknown> } })
      .context;
    const status = context?.status;
    let detail: string | null = null;
    try {
      const body = (await context?.json?.()) as { error?: unknown } | undefined;
      if (typeof body?.error === 'string' && body.error) detail = body.error;
    } catch {
      // Response body wasn't JSON; fall back to the SDK error message.
    }
    throw new ApiError(
      status === 404
        ? 'Account deletion is not set up yet. Please contact support@oncosense.app.'
        : (detail ?? `Failed to delete account: ${error.message}`),
      error,
    );
  }
}
