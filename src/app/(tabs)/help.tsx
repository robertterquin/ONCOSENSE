import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { ProfileButton } from '@/components/account/ProfileButton';
import { ResourceRow } from '@/components/help/ResourceRow';
import {
  ErrorState,
  LoadingState,
  Arrive,
  useArrival,
  Button,
  Chip,
  EmptyState,
  ListRow,
  Screen,
  SearchField,
  Section,
  Text,
} from '@/components/ui';
import { CRISIS_LINE } from '@/constants/crisis';
import { useFocus } from '@/hooks/useFocus';
import { useAllResources } from '@/hooks/useResources';
import {
  helpSectionsFor,
  isNear,
  matchesResource,
  REGIONS,
  type HelpSection,
  type Region,
} from '@/lib/help';
import { callPhone } from '@/lib/links';
import { showToast } from '@/stores/toastStore';
import { space } from '@/theme/tokens';
import type { Resource } from '@/types/resource';

// The Help tab (redesign Phase 5, search in Phase 15): the crisis line first, then
// hotlines, screening centers, help with costs and support groups, filtered by region
// and by what's typed in the search field. Learn opens it at
// screening centers (`?section=screening`).

/** Rows shown in a section before "Show N more". */
const FIRST_ROWS = 3;

export default function HelpTab() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const resources = useAllResources();
  const sections = helpSectionsFor(useFocus());
  const [region, setRegion] = useState<Region | null>(null);
  const [search, setSearch] = useState('');
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const reduceMotion = useReducedMotion();
  const [listY, setListY] = useState<number | null>(null);
  const [offsets, setOffsets] = useState<Record<string, number>>({});

  // On every visit with `?section=` (the tab stays mounted), once the sections are laid out.
  useFocusEffect(
    useCallback(() => {
      const y = section ? offsets[section] : undefined;
      if (y !== undefined && listY !== null) {
        scrollRef.current?.scrollTo({
          y: Math.max(0, listY + y - space.md),
          animated: !reduceMotion,
        });
        router.setParams({ section: undefined });
      }
    }, [section, listY, offsets, reduceMotion]),
  );

  const arrived = useArrival(resources.isPending);
  return (
    <Screen
      inTabs
      tab="help"
      title="Help"
      titleAside={<ProfileButton />}
      onRefresh={() => resources.refetch()}
      refreshing={resources.isRefetching}
      scrollRef={scrollRef}>
      <SearchField
        accessibilityLabel="Search hotlines and centers"
        placeholder="Hotlines and centers"
        value={search}
        onChangeText={setSearch}
      />
      <CrisisPanel />

      <View style={styles.near}>
        <Text variant="row">Near</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          accessibilityRole="radiogroup"
          accessibilityLabel="Near">
          {[null, ...REGIONS].map((option) => (
            <Chip
              key={option ?? 'all'}
              kind="radio"
              tone="help"
              label={option ?? 'All of the Philippines'}
              selected={region === option}
              onPress={() => setRegion(option)}
            />
          ))}
        </ScrollView>
      </View>

      {resources.isPending ? (
        <LoadingState variant="help" message="Loading help contacts" />
      ) : (
        <View
          onLayout={(event) => {
            const y = event.nativeEvent.layout.y;
            setListY((current) => (current === y ? current : y));
          }}>
          <Arrive animate={arrived}>
            {resources.isError ? (
              <ErrorState
                message="Couldn't load help contacts. Check your connection and try again."
                onRetry={() => resources.refetch()}
              />
            ) : search.trim() &&
              sections.every(
                (helpSection) =>
                  !resources.data[helpSection.list].some(
                    (r) => isNear(r, region) && matchesResource(r, search),
                  ),
              ) ? (
              <EmptyState
                icon="search"
                title={`Nothing for "${search.trim()}"`}
                message={
                  region
                    ? `No matches in ${region}. Try "All of the Philippines" or a different word.`
                    : 'Try a city, a hospital name or a number.'
                }
                action={
                  region
                    ? { label: 'All of the Philippines', onPress: () => setRegion(null) }
                    : undefined
                }
              />
            ) : (
              sections.map((helpSection) => (
                <View
                  key={helpSection.key}
                  onLayout={(event) => {
                    const y = event.nativeEvent.layout.y;
                    setOffsets((current) =>
                      current[helpSection.key] === y
                        ? current
                        : { ...current, [helpSection.key]: y },
                    );
                  }}>
                  <ResourceSection
                    section={helpSection}
                    resources={resources.data[helpSection.list].filter(
                      (r) => isNear(r, region) && (!search.trim() || matchesResource(r, search)),
                    )}
                    searching={Boolean(search.trim())}
                  />
                </View>
              ))
            )}
          </Arrive>
        </View>
      )}
    </Screen>
  );
}

/** "Feeling overwhelmed?" on a soft teal tint, with 24/7 NCMH hotline options that work offline. */
function CrisisPanel() {
  const copyHotline = async () => {
    await Clipboard.setStringAsync(CRISIS_LINE.display);
    showToast(`Copied ${CRISIS_LINE.display}`);
  };

  return (
    <Section look="tinted" tint="helpTint" divided={false}>
      <View style={styles.crisis}>
        <Text variant="section" tone="onHelpTint" accessibilityRole="header">
          Feeling overwhelmed?
        </Text>
        <Text variant="body" tone="onHelpTint">
          Talk to someone now. The {CRISIS_LINE.name} is open 24 hours — {CRISIS_LINE.landline}{' '}
          (toll-free Luzon landline), {CRISIS_LINE.display} (Globe), or {CRISIS_LINE.smartDisplay}{' '}
          (Smart; standard mobile rates may apply).
        </Text>
        <Button
          title={`Call ${CRISIS_LINE.display} (Globe)`}
          icon="phone"
          variant="help"
          accessibilityHint={`Calls the ${CRISIS_LINE.name}`}
          onPress={() => callPhone(CRISIS_LINE.dial)}
        />
        <View style={styles.crisisMore}>
          <Button
            title={`Call ${CRISIS_LINE.landline} (toll-free)`}
            icon="phone"
            variant="secondary"
            small
            fullWidth={false}
            onPress={() => callPhone(CRISIS_LINE.landline)}
          />
          <Button
            title={`Call ${CRISIS_LINE.smartDisplay}`}
            icon="phone"
            variant="secondary"
            small
            fullWidth={false}
            onPress={() => callPhone(CRISIS_LINE.smartDial)}
          />
          <Button
            title="Copy number"
            icon="copy"
            variant="quiet"
            small
            fullWidth={false}
            onPress={() => void copyHotline()}
          />
        </View>
      </View>
    </Section>
  );
}

function ResourceSection({
  section,
  resources,
  searching,
}: {
  section: HelpSection;
  resources: Resource[];
  searching: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  // While searching, every match shows and sections without one step aside.
  if (searching && !resources.length) return null;
  const shown = showAll || searching ? resources : resources.slice(0, FIRST_ROWS);
  const hidden = resources.length - shown.length;
  return (
    <Section title={section.title}>
      {resources.length === 0 ? (
        <ListRow title={section.empty} titleTone="muted" />
      ) : (
        shown.map((resource) => <ResourceRow key={resource.id} resource={resource} />)
      )}
      {hidden > 0 ? (
        <ListRow
          title={`Show ${hidden} more`}
          titleTone="action"
          onPress={() => setShowAll(true)}
        />
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  near: { gap: space.sm },
  chips: { gap: space.sm, paddingRight: space.xl },
  crisis: { gap: space.md },
  crisisMore: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
