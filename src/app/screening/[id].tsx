import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { userAge } from '@/api/auth';
import { StepProgress } from '@/components/learn/CheckSteps';
import {
  BottomActionBar,
  Button,
  DateRow,
  ErrorState,
  ListRow,
  Screen,
  Section,
  Sheet,
  StepList,
  Text,
} from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { useSelfChecks } from '@/hooks/useSelfChecks';
import {
  formatLongDate,
  formatShortDate,
  formatShortMonthDay,
  parseDbTimestamp,
} from '@/lib/dates';
import { rescheduleSelfCheckReminder } from '@/lib/notifications/service';
import { nextDueAfter, SCREENING_TESTS, screeningId } from '@/lib/screening';
import { historyFor, lastDoneDate } from '@/lib/selfCheck';
import { useUser } from '@/stores/authStore';
import { useSelfCheckStore } from '@/stores/selfCheckStore';
import { showToast } from '@/stores/toastStore';
import { space } from '@/theme/tokens';

// A screening test (design refresh Phase 23; steps since Phase 25, like a self-check
// guide): what it finds, whether it's for you, how to book it, and "I've had it" with
// the date, which sets the next one.

const back = () => (router.canGoBack() ? router.back() : router.replace('/today'));
const findCenter = () => router.navigate({ pathname: '/help', params: { section: 'screening' } });

export default function ScreeningScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const test = SCREENING_TESTS.find((item) => item.id === id);
  const age = userAge(useUser());
  const now = useNow(60_000);
  const followedStatus = useSelfChecks(now).screenings.find((item) => item.test?.id === id);
  const storeState = useSelfCheckStore();
  const markDone = storeState.markDone;
  const [current, setCurrent] = useState(0);
  const [recording, setRecording] = useState(false);
  const [date, setDate] = useState(() => new Date());

  if (!test) {
    return (
      <Screen back={{ label: 'Back', onPress: back }}>
        <ErrorState message="This test isn't in the app any more." />
      </Screen>
    );
  }
  const historyKey = screeningId(test);
  const history = followedStatus?.history ?? historyFor(storeState, historyKey);
  const lastDone = followedStatus?.lastDone ?? lastDoneDate(storeState, historyKey);
  const due =
    followedStatus !== undefined
      ? followedStatus.due
      : lastDone
        ? nextDueAfter(lastDone, test.months(age), now)
        : null;
  const isDue =
    followedStatus !== undefined
      ? followedStatus.isDue
      : due !== null && due.getTime() <= now.getTime();
  const talk = test.months(age) === null;
  const doneLabel = talk ? "I've talked to my doctor" : "I've had it";

  const save = () => {
    markDone(historyKey, date);
    void rescheduleSelfCheckReminder();
    setRecording(false);
    showToast(talk ? 'Noted' : `${test.title} recorded`, 'success');
  };

  const next = !followedStatus && !lastDone
    ? 'Follow this cancer in Your cancers to keep track, or record it here.'
    : due === null && lastDone
      ? `Done ${formatShortDate(lastDone)}.`
      : isDue
        ? lastDone
          ? `Last done ${formatShortDate(lastDone)}. Due now.`
          : 'Not recorded yet. Record it once you’ve had it.'
        : due
          ? `Next on ${formatLongDate(due)}.`
          : 'Not recorded yet. Record it once you’ve had it.';
  const steps = [
    { title: 'What it finds', body: <Text variant="reading">{test.about}</Text> },
    {
      title: 'Is it for you',
      body: <Text variant="reading">{`${test.who}. ${test.howOften(age)}.`}</Text>,
    },
    {
      title: talk ? 'Talk to a doctor' : 'Book it',
      body: (
        <>
          <Text variant="reading">{test.howToGet}</Text>
          {talk ? null : (
            <Button
              title="Find a screening center"
              icon="hospital"
              variant="help"
              small
              fullWidth={false}
              onPress={findCenter}
            />
          )}
        </>
      ),
    },
    {
      title: talk ? 'Record the talk' : 'Record it when you’ve had it',
      body: <Text variant="reading">{next}</Text>,
    },
  ];
  const last = current === steps.length - 1;

  return (
    <Screen
      // The top-left back steps back, and leaves from the first step.
      back={
        current > 0
          ? { label: `Step ${current}`, onPress: () => setCurrent(current - 1) }
          : { label: 'Back', onPress: back }
      }
      title={test.title}
      subtitle={`${test.howOften(age)} · ${test.who}`}
      bottomBar={
        <BottomActionBar>
          <Button
            title={last ? doneLabel : 'Next step'}
            onPress={last ? () => setRecording(true) : () => setCurrent(current + 1)}
          />
        </BottomActionBar>
      }>
      <StepProgress
        current={current}
        total={steps.length}
        tag={
          due
            ? isDue
              ? { tone: 'due', label: 'Due now' }
              : { tone: 'next', label: `Next ${formatShortMonthDay(due)}` }
            : undefined
        }
      />
      <StepList steps={steps.map((step) => ({ title: step.title }))} current={current}>
        {steps[current].body}
      </StepList>

      {history.length ? (
        <Section title="Your tests">
          {history.slice(0, 6).map((entry) => (
            <ListRow key={entry.date} title={formatShortDate(parseDbTimestamp(entry.date))} />
          ))}
        </Section>
      ) : null}
      <Text variant="supporting" tone="muted" style={styles.source}>
        Source: {test.source}. Ask a doctor what suits you; this is general information.
      </Text>

      <Sheet visible={recording} onClose={() => setRecording(false)} title={doneLabel}>
        <Section>
          <DateRow
            label="When"
            text={formatShortDate(date)}
            value={date}
            onChange={setDate}
            maximumDate={now}
          />
        </Section>
        <Button title="Save" onPress={save} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  source: { paddingTop: space.sm },
});
