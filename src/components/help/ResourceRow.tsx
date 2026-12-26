import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { IconButton, ListRow, Sheet, Text } from '@/components/ui';
import { useResourceBookmarks } from '@/hooks/useBookmarkToggle';
import { formatShortDate } from '@/lib/dates';
import { callLabel, regionFor } from '@/lib/help';
import { callPhone, openWebPage } from '@/lib/links';
import { showToast } from '@/stores/toastStore';
import { space } from '@/theme/tokens';
import type { Resource } from '@/types/resource';

// One help contact (redesign Phase 5): name, place and number, a round call button,
// and a More menu with Save and Copy number. Contacts without a phone show their
// website instead.

export function ResourceRow({ resource }: { resource: Resource }) {
  const bookmarks = useResourceBookmarks();
  const [menu, setMenu] = useState(false);
  const saved = bookmarks.isSaved(resource);
  // The place only when it narrows things down ("Philippines" says nothing), and the
  // number on its own line so it never breaks in the middle.
  const place = regionFor(resource.location) === 'Nationwide' ? null : resource.location;
  const detail = [place, resource.phone ?? resource.website].filter(Boolean).join('\n');

  const copyNumber = async () => {
    setMenu(false);
    if (!resource.phone) return;
    await Clipboard.setStringAsync(resource.phone);
    showToast(`Copied ${resource.phone}`);
  };

  return (
    <>
      <ListRow
        title={resource.name}
        subtitle={detail || undefined}
        accessory={
          <View style={styles.actions}>
            {resource.phone ? (
              <IconButton
                icon="phone"
                look="help"
                size={44}
                accessibilityLabel={callLabel(resource)}
                onPress={() => callPhone(resource.phone!)}
              />
            ) : resource.website ? (
              <IconButton
                icon="external-link"
                look="tinted"
                size={44}
                accessibilityLabel={`Open ${resource.name}'s website`}
                onPress={() => openWebPage(resource.website!)}
              />
            ) : null}
            <IconButton
              icon="more"
              size={44}
              accessibilityLabel={`More for ${resource.name}`}
              onPress={() => setMenu(true)}
            />
          </View>
        }
      />
      <Sheet visible={menu} onClose={() => setMenu(false)} title={resource.name}>
        {resource.description ? (
          <Text variant="body" tone="muted">
            {resource.description}
          </Text>
        ) : null}
        {resource.checkedOn ? (
          <Text variant="supporting" tone="muted">
            Number checked {formatShortDate(resource.checkedOn)}
          </Text>
        ) : null}
        <ListRow
          icon="bookmark"
          title={saved ? 'Remove from saved' : 'Save to Profile'}
          onPress={() => {
            setMenu(false);
            bookmarks.toggle(resource);
          }}
        />
        {resource.phone ? (
          <ListRow icon="copy" title="Copy number" subtitle={resource.phone} onPress={copyNumber} />
        ) : null}
        {resource.website ? (
          <ListRow
            icon="globe"
            title="Open website"
            subtitle={resource.website}
            onPress={() => {
              setMenu(false);
              const url = resource.website!;
              if (Platform.OS === 'ios') {
                setTimeout(() => void openWebPage(url), 350);
              } else {
                void openWebPage(url);
              }
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
