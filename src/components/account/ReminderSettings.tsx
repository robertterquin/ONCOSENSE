import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip, DateField, Icon, ListRow, Sheet, Switch, Text } from '@/components/ui';
import { useFocus } from '@/hooks/useFocus';
import { formatTime } from '@/lib/dates';
import { setReminderTime, setNotificationTypeEnabled } from '@/lib/notifications/service';
import {
  useNotificationPrefs,
  type NotificationType,
  type ReminderTime,
} from '@/stores/notificationStore';
import { radii, space } from '@/theme/tokens';
import { useDesign } from '@/theme/useTheme';

// One reminder in Settings (redesign Phase 6): a switch, and a sheet to change when it
// fires (and, for self-checks, a link to Your cancers).

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const TITLES: Record<NotificationType, string> = {
  self_check: 'Self-checks',
  daily_checkin: 'Daily check-in',
  appointments: 'Treatments and appointments',
  weekly_tip: 'Weekly health tip',
};

const toDate = (time: ReminderTime) => {
  const date = new Date();
  date.setHours(time.hour, time.minute, 0, 0);
  return date;
};

/** "On the day a check is due, 9:00 AM" */
function describeReminder(type: NotificationType, time: ReminderTime, weekly: boolean): string {
  const at = formatTime(toDate(time));
  switch (type) {
    case 'self_check':
      return `On the day a check is due, ${at}`;
    case 'daily_checkin':
      return weekly ? `${WEEKDAYS[(time.weekday ?? 7) - 1]}s, ${at}` : `Every day, ${at}`;
    case 'appointments':
      return `The evening before, ${at}`;
    case 'weekly_tip':
      return `${WEEKDAYS[(time.weekday ?? 7) - 1]}s, ${at}`;
  }
}

export function ReminderRow({ type }: { type: NotificationType }) {
  const on = useNotificationPrefs((state) => state.enabled && state.types[type]);
  const masterOn = useNotificationPrefs((state) => state.enabled);
  const time = useNotificationPrefs((state) => state.times[type]);
  const [editing, setEditing] = useState(false);
  // After treatment the check-in is weekly, on a day the person picks.
  const focus = useFocus();
  const weekly = type === 'weekly_tip' || (type === 'daily_checkin' && focus === 'finished');
  const title = type === 'daily_checkin' && weekly ? 'Weekly check-in' : TITLES[type];
  return (
    <>
      <ListRow
        title={title}
        subtitle={describeReminder(type, time, weekly)}
        accessibilityHint="Changes when this reminder comes"
        onPress={() => setEditing(true)}
        accessory={
          <Switch
            accessibilityLabel={title}
            value={on}
            disabled={!masterOn}
            onValueChange={(value) => void setNotificationTypeEnabled(type, value)}
          />
        }
      />
      <Sheet visible={editing} onClose={() => setEditing(false)} title={title}>
        {masterOn ? null : (
          <Text variant="supporting" tone="muted">
            Reminders are off. Turn them on above for this to take effect.
          </Text>
        )}
        <TimePicker
          value={time}
          onChange={(next) => void setReminderTime(type, { ...time, ...next })}
        />
        {weekly ? (
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Day">
            {WEEKDAYS.map((day, index) => (
              <Chip
                key={day}
                kind="radio"
                label={day.slice(0, 3)}
                selected={(time.weekday ?? 7) === index + 1}
                onPress={() => void setReminderTime(type, { ...time, weekday: index + 1 })}
              />
            ))}
          </View>
        ) : null}
        {type === 'self_check' ? (
          <ListRow
            title="Your cancers"
            titleTone="action"
            onPress={() => {
              setEditing(false);
              router.push('/checks');
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function TimePicker({
  value,
  onChange,
}: {
  value: ReminderTime;
  onChange: (time: { hour: number; minute: number }) => void;
}) {
  const { palette } = useDesign();
  const date = toDate(value);
  return (
    <View style={styles.field}>
      <Text variant="row">Time</Text>
      <DateField
        mode="time"
        value={date}
        onChange={(picked) => onChange({ hour: picked.getHours(), minute: picked.getMinutes() })}
        accessibilityLabel={`Time, ${formatTime(date)}`}>
        <View
          style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Icon name="clock" size={20} tone="action" />
          <Text variant="body">{formatTime(date)}</Text>
        </View>
      </DateField>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 54,
    paddingHorizontal: space.lg,
    borderRadius: radii.control,
    borderWidth: 1.5,
  },
});
