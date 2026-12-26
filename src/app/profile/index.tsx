import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { userDisplayName, userProfilePictureUrl } from '@/api/auth';
import { LegalSheet, type LegalTitle } from '@/components/account/LegalSheet';
import { Button, ListRow, Screen, Section, Sheet, Text } from '@/components/ui';
import { APP_TAGLINE, APP_VERSION } from '@/constants/app';
import { useSignOut } from '@/hooks/useAuth';
import { useBookmarkedQuestions, useBookmarkedResources } from '@/hooks/useBookmarks';
import { useFocus } from '@/hooks/useFocus';
import { initials } from '@/lib/community';
import { confirm } from '@/lib/confirm';
import { FOCUS_OPTIONS } from '@/lib/focus';
import { useAuthStore } from '@/stores/authStore';
import { showToast } from '@/stores/toastStore';
import { radii, space } from '@/theme/tokens';
import { useDesign } from '@/theme/useTheme';

// Profile (redesign Phase 6): who you are, what the app is set up for, and the way to
// Saved, Settings and the legal pages.

const back = () => (router.canGoBack() ? router.back() : router.replace('/today'));

export default function ProfileScreen() {
  const user = useAuthStore((state) => state.user);
  const signOut = useSignOut();
  const focus = useFocus();
  const focusTitle = FOCUS_OPTIONS.find((option) => option.value === focus)?.title ?? null;
  const savedCount =
    (useBookmarkedQuestions().data?.length ?? 0) + (useBookmarkedResources().data?.length ?? 0);
  const [legal, setLegal] = useState<LegalTitle | null>(null);
  const [about, setAbout] = useState(false);
  const name = user ? userDisplayName(user) : 'Guest';

  const logOut = async () => {
    const ok = await confirm({
      title: 'Log out?',
      message: 'Your check-ins and saved items stay in your account.',
      confirmText: 'Log out',
      cancelText: 'Stay',
    });
    if (ok) signOut.mutate();
  };

  return (
    <Screen back={{ label: 'Back', onPress: back }}>
      <View style={styles.header}>
        <Avatar name={user ? name : null} pictureUrl={userProfilePictureUrl(user)} />
        <View style={styles.headerText}>
          <Text variant="title" accessibilityRole="header" style={styles.centered}>
            {name}
          </Text>
          <Text variant="supporting" tone="muted" style={styles.centered}>
            {user?.email ?? 'Looking around without an account'}
          </Text>
        </View>
        {user ? (
          <Button
            title="Edit profile"
            variant="secondary"
            small
            fullWidth={false}
            onPress={() => router.push('/profile/edit')}
          />
        ) : (
          <Button
            title="Sign in or create an account"
            fullWidth={false}
            onPress={() => router.push('/welcome')}
          />
        )}
      </View>

      <Section>
        <ListRow
          icon="flag"
          title="Focus"
          subtitle={focusTitle ?? 'Choose what the app shows you'}
          onPress={() => router.push('/journey/focus')}
        />
        <ListRow
          icon="bookmark"
          title="Saved"
          trailing={savedCount ? `${savedCount}` : undefined}
          onPress={() => router.push('/profile/saved')}
        />
        <ListRow icon="sliders" title="Settings" onPress={() => router.push('/profile/settings')} />
      </Section>

      <Section>
        <ListRow icon="info" title="About OncoSense" onPress={() => setAbout(true)} />
        <ListRow
          icon="shield"
          title="Privacy policy"
          onPress={() => setLegal('Privacy policy')}
        />
        <ListRow
          icon="book"
          title="Terms of service"
          onPress={() => setLegal('Terms of service')}
        />
        <ListRow
          icon="stethoscope"
          title="Medical disclaimer"
          onPress={() => setLegal('Medical disclaimer')}
        />
      </Section>

      {user ? (
        <Section>
          <ListRow
            icon="log-out"
            iconTone="danger"
            title={signOut.isPending ? 'Logging out' : 'Log out'}
            titleTone="danger"
            onPress={signOut.isPending ? undefined : logOut}
          />
        </Section>
      ) : null}
      <Text variant="caption" tone="muted" style={styles.version}>
        OncoSense {APP_VERSION}
      </Text>

      <LegalSheet open={legal} onClose={() => setLegal(null)} />
      <Sheet visible={about} onClose={() => setAbout(false)} title="About OncoSense">
        <Text variant="reading">
          OncoSense helps people in the Philippines learn the early signs of cancer, check
          themselves, keep track of treatment and find support. It shares general health
          information, not medical advice.
        </Text>
        <Text variant="supporting" tone="muted">
          {APP_TAGLINE} Version {APP_VERSION}.
        </Text>
        <ListRow
          icon="mail"
          title="Questions or feedback"
          subtitle="support@oncosense.app"
          onPress={async () => {
            try {
              await Linking.openURL('mailto:support@oncosense.app');
            } catch {
              await Clipboard.setStringAsync('support@oncosense.app');
              showToast('Copied support@oncosense.app');
            }
          }}
        />
        <Button
          title="Terms of service"
          variant="quiet"
          fullWidth={false}
          onPress={() => {
            setAbout(false);
            setTimeout(() => setLegal('Terms of service'), 350);
          }}
        />
        <Button
          title="Credits"
          variant="quiet"
          fullWidth={false}
          onPress={() => {
            setAbout(false);
            setTimeout(() => setLegal('Credits'), 350);
          }}
        />
      </Sheet>
    </Screen>
  );
}

function Avatar({ name, pictureUrl }: { name: string | null; pictureUrl: string | null }) {
  const { palette } = useDesign();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = failedUrl === pictureUrl;
  return (
    <View style={[styles.avatar, { backgroundColor: palette.raised }]}>
      {pictureUrl && !failed ? (
        <Image
          source={{ uri: pictureUrl }}
          style={styles.fill}
          contentFit="cover"
          onError={() => setFailedUrl(pictureUrl)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text variant="heading" tone="action">
          {name ? initials(name) : '?'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  // Centered, like the Apple ID page: photo, name and email, then a small edit button.
  header: { alignItems: 'center', gap: space.md, paddingBottom: space.sm },
  headerText: { alignItems: 'center', gap: 2 },
  centered: { textAlign: 'center' },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: radii.round,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  version: { textAlign: 'center' },
});
