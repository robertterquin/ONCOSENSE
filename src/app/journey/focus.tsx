import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  DateField,
  BottomActionBar,
  Button,
  Chip,
  ErrorState,
  Icon,
  ListRow,
  LoadingState,
  ProgressSegments,
  Screen,
  Section,
  SegmentedControl,
  Sheet,
  Text,
  type IconName,
} from '@/components/ui';
import { userAge, userGender } from '@/api/auth';
import { useCancerTypes } from '@/hooks/useCancerInfo';
import { useFocus, useSavedCancerId, useSaveFocus, useSaveMyCancer } from '@/hooks/useFocus';
import { useJourneySetup, useStartJourney } from '@/hooks/useJourney';
import { useFollowedCancers } from '@/hooks/useSelfChecks';
import { addDays, formatLongDate } from '@/lib/dates';
import { type JourneyFocus } from '@/lib/focus';
import { cancerKeyword } from '@/lib/help';
import { iconForCancer } from '@/lib/learn';
import { rescheduleForFocus } from '@/lib/notifications/service';
import {
  cancerAppliesToSex,
  defaultFollowed,
  followSummary,
  QUESTION_FOR,
  SCREENING_QUESTIONS,
  type CancerKey,
} from '@/lib/screening';
import { startOfDay } from '@/lib/selfCheck';
import { useIsSignedIn, useUser } from '@/stores/authStore';
import { useHabitsStore } from '@/stores/habitsStore';
import { useSelfCheckStore } from '@/stores/selfCheckStore';
import { showToast } from '@/stores/toastStore';
import { radii, space } from '@/theme/tokens';
import { useDesign } from '@/theme/useTheme';
import type { CancerType } from '@/types/cancerType';

// "What brings you here?" (redesign Phase 4): after sign-up, and from Journey or
// Profile to change it. Two choices: with cancer, which goes on to "About your cancer"
// (in treatment or finished, which cancer, and dates when signed in), or without.
// Without cancer, and after treatment, it ends by choosing which cancers to keep an eye
// on (design refresh Phase 24), with the recommended ones ticked.

type Kind = 'cancer' | 'learning';
type Stage = Exclude<JourneyFocus, 'learning'>;

const KINDS: { value: Kind; icon: IconName; title: string; description: string }[] = [
  {
    value: 'cancer',
    icon: 'ribbon',
    title: 'I have or had cancer',
    description: 'Track how you feel, treatments and follow-ups',
  },
  {
    value: 'learning',
    icon: 'book',
    title: "I don't have cancer",
    description: 'Early signs, checks and lowering my risk',
  },
];

const leave = () => (router.canGoBack() ? router.back() : router.replace('/today'));

const QUICK_DATES = [
  { label: 'Today', daysAgo: 0 },
  { label: '1 month ago', daysAgo: 30 },
  { label: '3 months ago', daysAgo: 90 },
  { label: '6 months ago', daysAgo: 180 },
  { label: '1 year ago', daysAgo: 365 },
];

export default function FocusScreen() {
  const current = useFocus();
  const signedIn = useIsSignedIn();
  const setup = useJourneySetup();
  const saveFocus = useSaveFocus();
  const saveMyCancer = useSaveMyCancer();
  const startJourney = useStartJourney();
  const myCancerId = useSavedCancerId();
  const cancers = useCancerTypes();
  const [kind, setKind] = useState<Kind | null>(
    current === null ? null : current === 'learning' ? 'learning' : 'cancer',
  );
  const [stage, setStage] = useState<Stage>(current === 'finished' ? 'finished' : 'treatment');
  const [step, setStep] = useState<'focus' | 'about' | 'cancers'>('focus');
  const user = useUser();
  const sex = userGender(user);
  const age = userAge(user);
  const { followed } = useFollowedCancers();
  const answers = useSelfCheckStore((state) => state.answers);
  const setFollowed = useSelfCheckStore((state) => state.setFollowed);
  const setAnswer = useSelfCheckStore((state) => state.setAnswer);
  const [picks, setPicks] = useState<CancerKey[]>([]);
  const [askingRisk, setAskingRisk] = useState<CancerType | null>(null);
  const [cancerId, setCancerId] = useState<string | null>(myCancerId);
  const [pickingCancer, setPickingCancer] = useState(false);
  const [startDate, setStartDate] = useState(() => setup.diagnosisDate ?? new Date());
  const [finishedDate, setFinishedDate] = useState(() => {
    const start = setup.diagnosisDate ?? new Date();
    const end = setup.cancerFreeDate ?? new Date();
    return end < start ? start : end;
  });
  const saving = saveFocus.isPending || saveMyCancer.isPending || startJourney.isPending;
  const steps = kind === 'cancer' && stage === 'finished' ? 3 : 2;
  // After treatment, their own cancer's follow-up is the care team's, so it isn't offered.
  const ownCancer = cancers.data?.find((cancer) => cancer.id === cancerId);
  const ownKey = kind === 'cancer' && ownCancer ? cancerKeyword(ownCancer.name) : null;

  const updateStartDate = (nextStart: Date) => {
    setStartDate(nextStart);
    if (finishedDate < nextStart) setFinishedDate(nextStart);
  };

  const chooseCancers = () => {
    // Switching from finished → learning brings recommended screenings back (including
    // the cancer that was previously excluded as careTeamCancer).
    const base =
      useSelfCheckStore.getState().followed === null ||
      (current === 'finished' && kind === 'learning')
        ? [...new Set([...defaultFollowed(sex, age), ...followed])]
        : followed;
    setPicks(base.filter((key) => key !== ownKey));
    setStep('cancers');
  };

  const newFocus: JourneyFocus = kind === 'learning' ? 'learning' : stage;
  const situationChanged = newFocus !== current || (kind === 'cancer' && cancerId !== myCancerId);

  const done = (message: string) => {
    if (step === 'cancers') setFollowed(picks.filter((key) => key !== ownKey));
    // A new situation gets its own suggested habits; earlier picks would hide them.
    if (situationChanged) useHabitsStore.getState().setChosenHabits(null);
    showToast(message, 'success');
    // The check-in reminder is for Journey focuses, check reminders for all but treatment.
    void rescheduleForFocus();
    router.replace('/today');
  };

  const next = () => {
    if (!kind) return;
    if (kind === 'cancer') return setStep('about');
    chooseCancers();
  };

  const finish = () => {
    if (kind === 'learning') {
      saveFocus.mutate('learning', {
        onSuccess: () => done('Saved. You can change this any time in Profile.'),
        onError: (error) => showToast(error.message, 'error'),
      });
      return;
    }
    // Guests have no account to keep a journey in: just the stage and the cancer.
    if (!signedIn) {
      saveFocus.mutate(stage, {
        onSuccess: () => {
          if (cancerId) saveMyCancer.mutate(cancerId);
          done('Saved. You can change this any time in Profile.');
        },
        onError: (error) => showToast(error.message, 'error'),
      });
      return;
    }
    startJourney.mutate(
      {
        focus: stage,
        diagnosisDate: startDate,
        cancerFreeDate: stage === 'finished' ? finishedDate : null,
        cancerTypeId: cancerId,
      },
      {
        onSuccess: () => done('Your journey is set up.'),
        onError: (error) => showToast(`Couldn't save: ${error.message}`, 'error'),
      },
    );
  };

  if (step === 'cancers') {
    const recommended = defaultFollowed(sex, age);
    const list = [...(cancers.data ?? [])]
      .filter((cancer) => {
        const key = cancerKeyword(cancer.name);
        return cancerAppliesToSex(key, sex) && key !== ownKey;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    const isRecommended = (name: string) => recommended.includes(cancerKeyword(name));
    const togglePick = (cancer: CancerType) => {
      const key = cancerKeyword(cancer.name);
      const on = picks.includes(key);
      const question = QUESTION_FOR[key];
      if (!on && question && !answers[question]) {
        setAskingRisk(cancer);
        return;
      }
      setPicks((prev) => (on ? prev.filter((item) => item !== key) : [...prev, key]));
    };
    const row = (cancer: (typeof list)[number]) => {
      const key = cancerKeyword(cancer.name);
      const on = picks.includes(key);
      return (
        <ListRow
          key={cancer.id}
          icon={iconForCancer(cancer.name)}
          title={cancer.name}
          subtitle={followSummary(key, age, answers, sex)}
          accessibilityLabel={`${cancer.name}, ${on ? 'selected' : 'not selected'}`}
          accessory={
            <Icon name={on ? 'circle-check' : 'circle'} size={26} tone={on ? 'action' : 'muted'} />
          }
          onPress={() => togglePick(cancer)}
        />
      );
    };
    const normalizedSex = sex?.toLowerCase();
    const who =
      normalizedSex === 'male' || normalizedSex === 'female'
        ? `a ${normalizedSex === 'male' ? 'man' : 'woman'}${age ? ` of ${age}` : ''}`
        : null;
    const riskQuestion = askingRisk ? QUESTION_FOR[cancerKeyword(askingRisk.name)] : undefined;
    return (
      <Screen
        back={{
          label: 'Back',
          onPress: () => setStep(kind === 'cancer' ? 'about' : 'focus'),
        }}
        title="Which cancers do you want to keep an eye on?"
        subtitle={
          recommended.length
            ? `We've ticked the ones recommended${who ? ` for ${who}` : ' for you'}.`
            : who && age
              ? 'No screening test is recommended at your age. Pick any that matter to you, or none.'
              : 'Pick the cancers that matter to you, or that run in your family.'
        }
        bottomBar={
          <BottomActionBar>
            <Button
              title="Finish"
              loading={saving}
              disabled={cancers.isPending || cancers.isError}
              onPress={finish}
            />
          </BottomActionBar>
        }>
        <ProgressSegments total={steps} done={steps} accessibilityLabel="Setup steps" />
        {cancers.isPending ? (
          <LoadingState variant="list" message="Loading cancers" />
        ) : cancers.isError ? (
          <ErrorState
            message="Couldn't load the cancer list. Check your connection and try again."
            onRetry={() => void cancers.refetch()}
          />
        ) : (
          <>
            {recommended.length ? (
              <Section title="Recommended for you">
                {list.filter((cancer) => isRecommended(cancer.name)).map(row)}
              </Section>
            ) : null}
            <Section title={recommended.length ? 'Others' : 'Cancers'}>
              {list.filter((cancer) => !isRecommended(cancer.name)).map(row)}
            </Section>
          </>
        )}
        <Text variant="supporting" tone="muted">
          Most people follow 3 or fewer. Add more if a cancer runs in your family. You can change
          these any time in Your cancers.
        </Text>
        <Sheet
          visible={askingRisk !== null}
          onClose={() => setAskingRisk(null)}
          title={askingRisk?.name ?? ''}>
          {riskQuestion ? (
            <>
              <Text variant="section">{SCREENING_QUESTIONS[riskQuestion].text}</Text>
              <Text variant="supporting" tone="muted">
                {SCREENING_QUESTIONS[riskQuestion].note}
              </Text>
              <Section>
                {SCREENING_QUESTIONS[riskQuestion].answers.map((answer) => (
                  <ListRow
                    key={answer.value}
                    title={answer.label}
                    accessory={
                      answers[riskQuestion] === answer.value ? (
                        <Icon name="check" size={22} tone="action" bold />
                      ) : (
                        <></>
                      )
                    }
                    onPress={() => {
                      setAnswer(riskQuestion, answer.value);
                      if (askingRisk) {
                        const key = cancerKeyword(askingRisk.name);
                        setPicks((prev) => (prev.includes(key) ? prev : [...prev, key]));
                      }
                      setAskingRisk(null);
                    }}
                  />
                ))}
              </Section>
            </>
          ) : null}
        </Sheet>
      </Screen>
    );
  }

  if (step === 'about') {
    const sortedCancers = [...(cancers.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    const selectedCancer = sortedCancers.find((c) => c.id === cancerId) ?? null;
    const cancerTitle = selectedCancer
      ? selectedCancer.name
      : cancerId === 'none'
        ? "Not listed, or I'd rather not say"
        : 'Select your cancer';
    return (
      <Screen
        back={{ label: 'Back', onPress: () => setStep('focus') }}
        title="About your cancer"
        subtitle="This tailors your habits and checks. You can change it later."
        bottomBar={
          <BottomActionBar>
            {stage === 'finished' ? (
              <Button title="Continue" onPress={chooseCancers} />
            ) : (
              <Button title="Finish" loading={saving} onPress={finish} />
            )}
          </BottomActionBar>
        }>
        <ProgressSegments total={steps} done={2} accessibilityLabel="Setup steps" />
        <Section title="Are you in treatment now?" look="plain">
          <SegmentedControl<Stage>
            accessibilityLabel="Are you in treatment now?"
            value={stage}
            onChange={setStage}
            options={[
              { value: 'treatment', label: 'Yes' },
              { value: 'finished', label: "No, I've finished" },
            ]}
          />
        </Section>
        <Section title="Which cancer?">
          <ListRow
            icon={selectedCancer ? iconForCancer(selectedCancer.name) : 'ribbon'}
            iconTone="action"
            title={cancerTitle}
            subtitle={selectedCancer ? 'Tap to change' : "We'll show its guide on Today and Learn"}
            onPress={() => setPickingCancer(true)}
          />
        </Section>
        {signedIn ? (
          <DateQuestion
            title="When did treatment start?"
            value={startDate}
            onChange={updateStartDate}
          />
        ) : (
          <Text variant="supporting" tone="muted">
            Journey keeps your check-ins in your account, so you&apos;ll need to sign in to use it.
          </Text>
        )}
        {signedIn && stage === 'finished' ? (
          <DateQuestion
            title="When did treatment finish?"
            value={finishedDate}
            onChange={setFinishedDate}
            minimumDate={startDate}
          />
        ) : null}
        <Sheet
          visible={pickingCancer}
          onClose={() => setPickingCancer(false)}
          title="Which cancer?">
          <Section>
            {sortedCancers.map((cancer) => (
              <ListRow
                key={cancer.id}
                icon={iconForCancer(cancer.name)}
                iconTone="action"
                title={cancer.name}
                accessory={
                  cancerId === cancer.id ? (
                    <Icon name="check" size={22} tone="action" bold />
                  ) : (
                    <></>
                  )
                }
                onPress={() => {
                  setCancerId(cancer.id);
                  setPickingCancer(false);
                }}
              />
            ))}
            <ListRow
              title="Not listed, or I'd rather not say"
              accessory={
                cancerId === 'none' ? <Icon name="check" size={22} tone="action" bold /> : <></>
              }
              onPress={() => {
                setCancerId('none');
                setPickingCancer(false);
              }}
            />
          </Section>
        </Sheet>
      </Screen>
    );
  }

  return (
    <Screen
      back={current || router.canGoBack() ? { label: 'Back', onPress: leave } : undefined}
      title="What brings you here?"
      subtitle="We'll show what matters to you. You can change this any time."
      bottomBar={
        <BottomActionBar>
          {current ? null : (
            <Button
              title="Skip"
              variant="tinted"
              disabled={saving}
              onPress={() => {
                setKind('learning');
                saveFocus.mutate('learning', {
                  onSuccess: () => router.replace('/today'),
                  onError: (error) => showToast(error.message, 'error'),
                });
              }}
              style={styles.flex1}
            />
          )}
          <Button
            title="Continue"
            disabled={!kind}
            loading={saving}
            onPress={next}
            style={styles.flex2}
          />
        </BottomActionBar>
      }>
      <ProgressSegments total={steps} done={1} accessibilityLabel="Setup steps" />
      <View accessibilityRole="radiogroup" style={styles.options}>
        {KINDS.map((option) => (
          <FocusOption
            key={option.value}
            icon={option.icon}
            title={option.title}
            description={option.description}
            selected={kind === option.value}
            onPress={() => setKind(option.value)}
          />
        ))}
      </View>
    </Screen>
  );
}

/** An onboarding card (Headspace-style): icon tile, title and line; picked fills in. */
function FocusOption({
  icon,
  title,
  description,
  selected,
  onPress,
}: {
  icon: IconName;
  title: string;
  description: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { palette } = useDesign();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${description}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: selected ? palette.raised : palette.surface,
          borderColor: selected ? palette.action : 'transparent',
        },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.tile, { backgroundColor: selected ? palette.action : palette.raised }]}>
        <Icon name={icon} size={22} tone={selected ? 'onAction' : 'action'} />
      </View>
      <View style={styles.optionText}>
        <Text variant={selected ? 'strong' : 'row'}>{title}</Text>
        <Text variant="supporting" tone="muted">
          {description}
        </Text>
      </View>
      {selected ? <Icon name="circle-check" size={24} tone="action" /> : null}
    </Pressable>
  );
}

function DateQuestion({
  title,
  value,
  onChange,
  minimumDate,
}: {
  title: string;
  value: Date;
  onChange: (date: Date) => void;
  minimumDate?: Date;
}) {
  const { palette } = useDesign();
  const [today] = useState(() => new Date());
  const minDay = minimumDate ? startOfDay(minimumDate).getTime() : null;
  const quickDates = QUICK_DATES.map((quick) => ({
    ...quick,
    date: addDays(today, -quick.daysAgo),
  })).filter(({ date }) => minDay === null || startOfDay(date).getTime() >= minDay);
  return (
    <Section title={title} look="plain">
      <DateField
        value={value}
        onChange={onChange}
        maximumDate={today}
        minimumDate={minimumDate}
        accessibilityLabel={`${title} ${formatLongDate(value)}`}>
        <View
          style={[
            styles.dateBox,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}>
          <Icon name="calendar" tone="action" />
          <Text variant="row" style={styles.flex1}>
            {formatLongDate(value)}
          </Text>
          <Text variant="supporting" tone="action">
            Change
          </Text>
        </View>
      </DateField>
      <View style={styles.chips}>
        {quickDates.map(({ label, date }) => (
          <Chip
            key={label}
            kind="radio"
            label={label}
            selected={value.toDateString() === date.toDateString()}
            onPress={() => onChange(date)}
          />
        ))}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  pressed: { opacity: 0.7 },
  options: { gap: space.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radii.section,
    borderWidth: 2,
  },
  optionText: { flex: 1, gap: 2 },
  tile: {
    width: 44,
    height: 44,
    borderRadius: radii.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radii.control,
    borderWidth: 1.5,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
