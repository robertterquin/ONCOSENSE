import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import {
  cancerFreeDateFromMetadata,
  diagnosisDateFromMetadata,
  hasCompletedJourneySetup,
  saveJourneySetupStatus,
} from '@/api/auth';
import {
  deleteAppointment,
  deleteJourneyEntry,
  deleteTreatment,
  fetchAppointments,
  fetchJourneyEntries,
  fetchMilestones,
  fetchTreatments,
  saveAppointment,
  saveJourneyEntry,
  saveMilestone,
  saveTreatment,
} from '@/api/journey';
import { isSameDay } from '@/lib/dates';
import {
  isDuplicateMilestone,
  journeyStartedMilestone,
  streakMilestone,
  treatmentMilestone,
} from '@/lib/journey';
import type { JourneyFocus } from '@/lib/focus';
import {
  cancelAppointmentReminder,
  scheduleAppointmentReminder,
} from '@/lib/notifications/service';
import { useUser, useUserId } from '@/stores/authStore';
import type { Appointment } from '@/types/appointment';
import type { JourneyEntry } from '@/types/journeyEntry';
import type { Milestone } from '@/types/milestone';
import type { Treatment } from '@/types/treatment';

import { useFocus } from './useFocus';
import { queryKeys } from './queryKeys';

// Replaces lib/providers/journey_provider.dart (and the parts of journey_service.dart
// that created milestones automatically).

export function useJourneyEntries() {
  const userId = useUserId();
  return useQuery({ queryKey: queryKeys.journeyEntries(userId), queryFn: fetchJourneyEntries });
}

export function useTreatments() {
  const userId = useUserId();
  return useQuery({ queryKey: queryKeys.treatments(userId), queryFn: fetchTreatments });
}

let syncedAppointmentsForUser: string | null = null;

/** Appointments, soonest first. Empty until the appointments table exists. */
export function useAppointments() {
  const userId = useUserId();
  const query = useQuery({
    queryKey: queryKeys.appointments(userId),
    queryFn: fetchAppointments,
    enabled: userId !== null,
  });
  // A new phone (or a reinstall, or switching accounts) has no reminders yet: set them once per signed-in user.
  useEffect(() => {
    if (!userId) {
      syncedAppointmentsForUser = null;
      return;
    }
    if (!query.data || syncedAppointmentsForUser === userId) return;
    syncedAppointmentsForUser = userId;
    for (const appointment of query.data) void scheduleAppointmentReminder(appointment);
  }, [query.data, userId]);
  return query;
}

export function useMilestones() {
  const userId = useUserId();
  return useQuery({ queryKey: queryKeys.milestones(userId), queryFn: fetchMilestones });
}

/** Journey setup from user metadata, so it's the same on every device. */
export function useJourneySetup() {
  const user = useUser();
  return {
    journeyStarted: hasCompletedJourneySetup(user),
    diagnosisDate: diagnosisDateFromMetadata(user),
    cancerFreeDate: cancerFreeDateFromMetadata(user),
  };
}

function useJourneyCache() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  const keys = {
    entries: queryKeys.journeyEntries(userId),
    treatments: queryKeys.treatments(userId),
    milestones: queryKeys.milestones(userId),
    appointments: queryKeys.appointments(userId),
  };

  /** Saves a milestone unless already achieved; never fails the primary save if it errors. */
  const addMilestoneIfNew = async (milestone: Milestone) => {
    try {
      const existing: Milestone[] =
        queryClient.getQueryData<Milestone[]>(keys.milestones) ??
        (await queryClient.fetchQuery({ queryKey: keys.milestones, queryFn: fetchMilestones }));
      if (isDuplicateMilestone(existing, milestone)) return;
      await saveMilestone(milestone);
      queryClient.setQueryData<Milestone[]>(keys.milestones, (list = []) =>
        [milestone, ...list].sort((a, b) => b.dateAchieved.getTime() - a.dateAchieved.getTime()),
      );
    } catch {
      // Secondary milestone write failed; keep the primary entry/treatment save successful.
    }
  };

  return { queryClient, keys, addMilestoneIfNew };
}

// ---- Setup ----

/** Saves the focus and dates; the first time, also records "Journey Started". */
export function useStartJourney() {
  const { addMilestoneIfNew } = useJourneyCache();
  const alreadyStarted = hasCompletedJourneySetup(useUser());
  return useMutation({
    mutationFn: async (setup: {
      focus: JourneyFocus;
      diagnosisDate: Date;
      cancerFreeDate?: Date | null;
      cancerTypeId?: string | null;
    }) => {
      // Updating metadata also refreshes the signed-in user in the auth store.
      await saveJourneySetupStatus({ journeyStarted: true, ...setup });
      if (!alreadyStarted) await addMilestoneIfNew(journeyStartedMilestone());
    },
  });
}

// ---- Entries ----

/** Adds or updates an entry, then records a streak milestone if one was reached. */
export function useSaveJourneyEntry() {
  const { queryClient, keys, addMilestoneIfNew } = useJourneyCache();
  const focus = useFocus();
  return useMutation({
    mutationFn: async (entry: JourneyEntry) => {
      await saveJourneyEntry(entry);
      const entries = [
        entry,
        ...(queryClient.getQueryData<JourneyEntry[]>(keys.entries) ?? []).filter(
          (e) => e.id !== entry.id,
        ),
      ].sort((a, b) => b.date.getTime() - a.date.getTime());
      queryClient.setQueryData(keys.entries, entries);

      // Day streaks don't fit weekly check-ins after treatment, and only trigger for today's entry.
      const now = new Date();
      const milestone =
        focus === 'finished' || !isSameDay(entry.date, now) ? null : streakMilestone(entries, now);
      if (milestone) await addMilestoneIfNew(milestone);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.entries }),
  });
}

export function useDeleteJourneyEntry() {
  const { queryClient, keys } = useJourneyCache();
  return useMutation({
    mutationFn: deleteJourneyEntry,
    onSuccess: (_result, entryId) =>
      queryClient.setQueryData<JourneyEntry[]>(keys.entries, (list) =>
        list?.filter((entry) => entry.id !== entryId),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.entries }),
  });
}

// ---- Treatments ----

/** Adds or updates a treatment, then records a progress milestone if one was reached. */
export function useSaveTreatment() {
  const { queryClient, keys, addMilestoneIfNew } = useJourneyCache();
  return useMutation({
    mutationFn: async (treatment: Treatment) => {
      const previous = (queryClient.getQueryData<Treatment[]>(keys.treatments) ?? []).find(
        (t) => t.id === treatment.id,
      );
      await saveTreatment(treatment);
      queryClient.setQueryData<Treatment[]>(keys.treatments, (list = []) =>
        previous ? list.map((t) => (t.id === treatment.id ? treatment : t)) : [...list, treatment],
      );
      const milestone = previous
        ? treatmentMilestone(treatment, new Date(), previous.completedSessions)
        : null;
      if (milestone) await addMilestoneIfNew(milestone);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.treatments }),
  });
}

/** Marks one more session as completed (up to the total). */
export function useIncrementSession() {
  const save = useSaveTreatment();
  return {
    ...save,
    increment: (treatment: Treatment, options?: Parameters<typeof save.mutate>[1]) => {
      if (treatment.completedSessions >= treatment.totalSessions) return;
      save.mutate({ ...treatment, completedSessions: treatment.completedSessions + 1 }, options);
    },
  };
}

export function useDeleteTreatment() {
  const { queryClient, keys } = useJourneyCache();
  return useMutation({
    mutationFn: deleteTreatment,
    onSuccess: (_result, treatmentId) =>
      queryClient.setQueryData<Treatment[]>(keys.treatments, (list) =>
        list?.filter((treatment) => treatment.id !== treatmentId),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.treatments }),
  });
}

export function useCelebrateMilestone() {
  const { queryClient, keys } = useJourneyCache();
  return useMutation({
    mutationFn: async (milestone: Milestone) => {
      const celebrated = { ...milestone, isCelebrated: true };
      await saveMilestone(celebrated);
      queryClient.setQueryData<Milestone[]>(keys.milestones, (list) =>
        list?.map((m) => (m.id === milestone.id ? celebrated : m)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.milestones }),
  });
}

// ---- Appointments ----

const byStart = (a: Appointment, b: Appointment) => a.startsAt.getTime() - b.startsAt.getTime();

/** Adds or updates an appointment and moves its reminder. */
export function useSaveAppointment() {
  const { queryClient, keys } = useJourneyCache();
  return useMutation({
    mutationFn: async (appointment: Appointment) => {
      await saveAppointment(appointment);
      queryClient.setQueryData<Appointment[]>(keys.appointments, (list = []) =>
        [appointment, ...list.filter((a) => a.id !== appointment.id)].sort(byStart),
      );
      await scheduleAppointmentReminder(appointment);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.appointments }),
  });
}

export function useDeleteAppointment() {
  const { queryClient, keys } = useJourneyCache();
  return useMutation({
    mutationFn: async (appointmentId: string) => {
      await deleteAppointment(appointmentId);
      queryClient.setQueryData<Appointment[]>(keys.appointments, (list = []) =>
        list.filter((a) => a.id !== appointmentId),
      );
      await cancelAppointmentReminder(appointmentId);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.appointments }),
  });
}
