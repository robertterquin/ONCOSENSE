import * as Print from 'expo-print';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { userDisplayName } from '@/api/auth';
import {
  Banner,
  BottomActionBar,
  Button,
  ErrorState,
  IconButton,
  ListRow,
  LoadingState,
  Screen,
  Section,
  SegmentedControl,
  StatTile,
  Switch,
  Text,
  TextField,
} from '@/components/ui';
import { useBookmarkedQuestions } from '@/hooks/useBookmarks';
import { useMyCancer } from '@/hooks/useCancerInfo';
import { useFocus } from '@/hooks/useFocus';
import {
  useAppointments,
  useJourneyEntries,
  useJourneySetup,
  useTreatments,
} from '@/hooks/useJourney';
import { useNow } from '@/hooks/useNow';
import { haptics } from '@/lib/haptics';
import { buildSummary, summaryHtml, summarySections } from '@/lib/summary';
import { useUser } from '@/stores/authStore';
import { showToast } from '@/stores/toastStore';
import { radii, space } from '@/theme/tokens';
import { useDesign } from '@/theme/useTheme';

// "Share with my doctor" (redesign Phase 4). The preview shows exactly what
// goes into the PDF before the share sheet (or, on the web, the print dialog) opens.

const close = () => (router.canGoBack() ? router.back() : router.replace('/journey'));

type Range = '30' | '90';

/**
 * On web, `expo-print`'s `Print.printAsync({ html })` ignores `html` and calls
 * `window.print()` on the live React Native Web UI. Render the report inside a hidden
 * iframe and print that document instead.
 */
function printHtmlOnWeb(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('Printing is not available in this browser'));
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    const cleanup = () => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    };
    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        reject(new Error('Could not open print preview'));
        return;
      }
      win.onafterprint = cleanup;
      win.focus();
      win.print();
      // Fallback cleanup in case the browser doesn't fire onafterprint.
      setTimeout(cleanup, 60_000);
      resolve();
    };
    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}

export default function SummaryScreen() {
  const user = useUser();
  const focus = useFocus();
  const myCancer = useMyCancer();
  const setup = useJourneySetup();
  const now = useNow(60_000);
  const entries = useJourneyEntries();
  const treatments = useTreatments();
  const appointments = useAppointments();
  const bookmarkedQuestions = useBookmarkedQuestions();
  const { palette } = useDesign();

  const [range, setRange] = useState<Range>('30');
  const [includeNotes, setIncludeNotes] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [questionInput, setQuestionInput] = useState('');
  const [questions, setQuestions] = useState<string[]>([]);

  // `isLoading`: a query switched off (appointments with no account) never stops pending.
  if (entries.isLoading || treatments.isLoading || appointments.isLoading) {
    return (
      <Screen back={{ label: 'Journey', onPress: close }}>
        <LoadingState message="Getting your check-ins" />
      </Screen>
    );
  }

  const failed =
    (entries.isError && !entries.data) ||
    (treatments.isError && !treatments.data) ||
    (appointments.isError && !appointments.data);
  if (failed) {
    return (
      <Screen back={{ label: 'Journey', onPress: close }} title="Summary for your doctor">
        <ErrorState
          message="Couldn't load your summary data. Check your connection and try again."
          onRetry={() => {
            void entries.refetch();
            void treatments.refetch();
            void appointments.refetch();
          }}
        />
      </Screen>
    );
  }

  const summary = buildSummary({
    name: userDisplayName(user),
    focus,
    cancerName: myCancer?.name ?? null,
    diagnosisDate: setup.diagnosisDate,
    cancerFreeDate: setup.cancerFreeDate,
    days: Number(range),
    now,
    entries: entries.data ?? [],
    treatments: treatments.data ?? [],
    appointments: appointments.data ?? [],
    includeNotes,
    questions,
  });
  const sections = summarySections(summary);
  const notesAvailable = summary.notesInRange;

  const addQuestion = () => {
    const trimmed = questionInput.trim();
    if (!trimmed) return;
    if (!questions.includes(trimmed)) {
      setQuestions((prev) => [...prev, trimmed]);
      haptics.lightImpact();
    }
    setQuestionInput('');
  };

  const removeQuestion = (index: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== index));
    haptics.selection();
  };

  const importSavedQuestions = () => {
    const saved = (bookmarkedQuestions.data ?? []).map((q) => q.title);
    if (!saved.length) {
      showToast('No saved community questions to import.');
      return;
    }
    const merged = Array.from(new Set([...questions, ...saved]));
    const added = merged.length - questions.length;
    setQuestions(merged);
    if (added === 0) {
      showToast('Your saved questions are already added.');
    } else {
      showToast(`Added ${added} question${added === 1 ? '' : 's'}`, 'success');
      haptics.success();
    }
  };

  const share = async () => {
    setSharing(true);
    try {
      const html = summaryHtml(summary);
      if (Platform.OS === 'web') {
        await printHtmlOnWeb(html);
        return;
      }
      const { uri } = await Print.printToFileAsync({ html });
      if (!(await Sharing.isAvailableAsync())) {
        showToast("Sharing isn't available on this device.", 'error');
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: 'Share your summary',
      });
    } catch (error) {
      showToast(`Couldn't make the PDF: ${(error as Error).message}`, 'error');
    } finally {
      setSharing(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        back={{ label: 'Journey', onPress: close }}
        title="Summary for your doctor"
        subtitle="A standardized clinical PDF you can send or print. Nothing is shared until you choose where."
        bottomBar={
          <BottomActionBar>
            <Button
              title={Platform.OS === 'web' ? 'Print or save as PDF' : 'Share PDF'}
              icon="share"
              loading={sharing}
              onPress={share}
            />
          </BottomActionBar>
        }>
      <SegmentedControl<Range>
        accessibilityLabel="Time period"
        value={range}
        onChange={setRange}
        options={[
          { value: '30', label: 'Last 30 days' },
          { value: '90', label: 'Last 90 days' },
        ]}
      />

      {summary.averages ? (
        <View style={styles.statsGrid}>
          <View style={styles.statsRow}>
            <StatTile
              label="Average pain"
              value={`${summary.averages.pain}`}
              detail={summary.trend ? `Trend: ${summary.trend.pain}` : 'out of 10'}
              valueTone={summary.trend?.pain === 'worse' ? 'sunInk' : 'ink'}
            />
            <StatTile
              label="Average energy"
              value={`${summary.averages.energy}`}
              detail={summary.trend ? `Trend: ${summary.trend.energy}` : 'out of 10'}
              valueTone={summary.trend?.energy === 'better' ? 'help' : 'ink'}
            />
          </View>
          <View style={styles.statsRow}>
            <StatTile
              label="Sleep quality"
              value={`${summary.averages.sleep}`}
              detail="out of 5 average"
              valueTone="action"
            />
            <StatTile
              label="Overall mood"
              value={`${summary.averages.mood}`}
              detail="out of 5 average"
              valueTone="action"
            />
          </View>
        </View>
      ) : null}

      <Section
        title="Questions for your doctor"
        subtitle="Bring questions to your appointment so you don't forget">
        <View style={styles.questionForm}>
          <TextField
            label="New question"
            placeholder="What can help with my fatigue?"
            value={questionInput}
            onChangeText={setQuestionInput}
            onSubmitEditing={addQuestion}
            returnKeyType="done"
          />
          <View style={styles.questionActions}>
            <Button title="Add question" variant="secondary" small onPress={addQuestion} />
            {bookmarkedQuestions.data?.length ? (
              <Button
                title={`Import saved (${bookmarkedQuestions.data.length})`}
                icon="bookmark"
                variant="quiet"
                small
                onPress={importSavedQuestions}
              />
            ) : null}
          </View>
        </View>

        {questions.length ? (
          <View style={styles.questionsList}>
            {questions.map((q, idx) => (
              <View
                key={idx}
                style={[
                  styles.questionChip,
                  { backgroundColor: palette.raised, borderColor: palette.line },
                ]}>
                <Text variant="body" style={styles.questionText}>
                  {q}
                </Text>
                <IconButton
                  icon="trash"
                  accessibilityLabel={`Remove question ${q}`}
                  onPress={() => removeQuestion(idx)}
                />
              </View>
            ))}
          </View>
        ) : null}
      </Section>

      {notesAvailable ? (
        <Section divided={false}>
          <ListRow
            title="Include my notes"
            subtitle="Notes can be personal; leave this off to keep them private"
            accessory={
              <Switch
                accessibilityLabel="Include my notes"
                value={includeNotes}
                onValueChange={setIncludeNotes}
              />
            }
          />
        </Section>
      ) : null}

      <Banner tone="info" title="What will be shared in the PDF">
        Standard clinical report formatted for quick review by your care team.
      </Banner>

      {sections.map((section) => (
        <Section key={section.title} title={section.title}>
          {section.rows.map((row, index) => (
            <ListRow
              key={index}
              title={row.label}
              trailing={row.value}
              subtitle={row.detail ?? (row.trend ? TREND_TEXT[row.trend] : undefined)}
              subtitleTone={row.trend ? TREND_TONE[row.trend] : 'muted'}
            />
          ))}
        </Section>
      ))}
    </Screen>
    </KeyboardAvoidingView>
  );
}

// Pain and energy rows say which way they went; amber when worse, teal when better.
const TREND_TEXT = {
  better: 'Better over the period',
  worse: 'Worse over the period',
  'about the same': 'About the same over the period',
} as const;
const TREND_TONE = { better: 'help', worse: 'sunInk', 'about the same': 'muted' } as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  statsGrid: { gap: space.sm },
  statsRow: { flexDirection: 'row', gap: space.sm },
  // One block in the card (no divider inside), padded like the card's rows.
  questionForm: { gap: space.md, paddingVertical: space.lg },
  questionActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  questionsList: {
    gap: space.xs,
    marginTop: space.xs,
  },
  questionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space.md,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    borderRadius: radii.control,
    borderWidth: 1,
  },
  questionText: {
    flex: 1,
    marginRight: space.sm,
  },
});
