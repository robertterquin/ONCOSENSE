import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

import {
  CHANNELS,
  OBSOLETE_CHANNEL_IDS,
  toExpoWeekday,
  type ReminderRequest,
  type ReminderTrigger,
} from './reminders';

// The only module that talks to expo-notifications (device.web.ts replaces it on the web,
// where local notifications aren't supported). Replaces flutter_local_notifications.

/** A notification that was shown on the device. */
export type DeliveredNotification = {
  /** The request identifier (e.g. `self-check-monthly`); one per reminder slot. */
  identifier: string;
  date: Date;
  title: string;
  body: string;
  type: string | null;
  payload: string | null;
};

let configurePromise: Promise<void> | null = null;

/** Shows notifications while the app is open and creates the Android channels. */
export async function configureNotifications(): Promise<void> {
  if (configurePromise) return configurePromise;
  configurePromise = (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await Promise.all(
        CHANNELS.map((channel) =>
          Notifications.setNotificationChannelAsync(channel.id, {
            name: channel.name,
            description: channel.description,
            importance:
              channel.importance === 'high' ? AndroidImportance.HIGH : AndroidImportance.DEFAULT,
            enableVibrate: true,
          }),
        ),
      );
      await Promise.all(
        OBSOLETE_CHANNEL_IDS.map((id) => Notifications.deleteNotificationChannelAsync(id)),
      );
    }
  })().catch((error) => {
    configurePromise = null;
    throw error;
  });
  return configurePromise;
}

function isPermissionAllowed(status: Notifications.NotificationPermissionsStatus): boolean {
  return (
    status.granted ||
    status.ios?.status === IosAuthorizationStatus.PROVISIONAL ||
    status.ios?.status === IosAuthorizationStatus.EPHEMERAL
  );
}

export async function hasPermission(): Promise<boolean> {
  return isPermissionAllowed(await Notifications.getPermissionsAsync());
}

export async function requestPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (isPermissionAllowed(current)) return true;
  if (!current.canAskAgain) return false;
  return isPermissionAllowed(await Notifications.requestPermissionsAsync());
}

function toTrigger(
  trigger: ReminderTrigger,
  channelId: string,
): Notifications.NotificationTriggerInput {
  // Delivery stays 'bestEffort' (inexact): exact alarms need SCHEDULE_EXACT_ALARM, which
  // Android 14 denies by default and Google Play limits to alarm and calendar apps.
  switch (trigger.kind) {
    case 'daily':
      return {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: trigger.hour,
        minute: trigger.minute,
        channelId,
      };
    case 'weekly':
      return {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: toExpoWeekday(trigger.weekday),
        hour: trigger.hour,
        minute: trigger.minute,
        channelId,
      };
    case 'monthly':
      return {
        type: Notifications.SchedulableTriggerInputTypes.MONTHLY,
        day: trigger.day,
        hour: trigger.hour,
        minute: trigger.minute,
        channelId,
      };
    case 'date':
      return {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: trigger.date,
        channelId,
      };
  }
}

/** Schedules (or replaces, by identifier) one reminder. */
export async function scheduleReminder(request: ReminderRequest): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: request.identifier,
    content: {
      title: request.title,
      body: request.body,
      data: request.data,
      color: request.color,
      sound: 'default',
    },
    trigger: toTrigger(request.trigger, request.channelId),
  });
}

/** Shows a notification now (test notification). Returns false where that isn't possible. */
export async function presentNow(request: Omit<ReminderRequest, 'trigger'>): Promise<boolean> {
  await Notifications.scheduleNotificationAsync({
    identifier: request.identifier,
    content: {
      title: request.title,
      body: request.body,
      data: request.data,
      color: request.color,
      sound: 'default',
    },
    // A channel-only trigger delivers right away on that Android channel.
    trigger: Platform.OS === 'android' ? { channelId: request.channelId } : null,
  });
  return true;
}

export async function scheduledIdentifiers(): Promise<string[]> {
  const requests = await Notifications.getAllScheduledNotificationsAsync();
  return requests.map((request) => request.identifier);
}

/** Pending reminders with a readable trigger, for the development check screen. */
export async function scheduledSummary(): Promise<{ identifier: string; trigger: string }[]> {
  const requests = await Notifications.getAllScheduledNotificationsAsync();
  return requests.map((request) => {
    const { channelId: _channelId, ...trigger } = (request.trigger ?? {}) as Record<
      string,
      unknown
    >;
    return { identifier: request.identifier, trigger: JSON.stringify(trigger) };
  });
}

export async function cancelReminders(identifiers: string[]): Promise<void> {
  await Promise.all(
    identifiers.map((identifier) => Notifications.cancelScheduledNotificationAsync(identifier)),
  );
}

export async function cancelAllReminders(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

function toDelivered(notification: Notifications.Notification): DeliveredNotification {
  const { content, identifier } = notification.request;
  const data = (content.data ?? {}) as Record<string, unknown>;
  return {
    identifier,
    date: new Date(notification.date),
    title: content.title ?? '',
    body: content.body ?? '',
    type: typeof data.type === 'string' ? data.type : null,
    payload: typeof data.payload === 'string' ? data.payload : null,
  };
}

/** Calls `listener` when the user taps a notification, including the one that opened the app. */
export function onNotificationTapped(
  listener: (notification: DeliveredNotification) => void,
): () => void {
  const seen = new Set<string>();
  const handle = (response: Notifications.NotificationResponse) => {
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const key = `${response.notification.request.identifier}:${response.notification.date}`;
    if (seen.has(key)) return;
    seen.add(key);
    listener(toDelivered(response.notification));
  };
  try {
    const initial = Notifications.getLastNotificationResponse();
    if (initial) {
      handle(initial);
      Notifications.clearLastNotificationResponse();
    }
  } catch {
    // Last notification response may be unavailable on unsupported runtimes.
  }
  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  return () => {
    subscription.remove();
  };
}
