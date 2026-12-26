import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';

import {
  EmptyState,
  ListRow,
  PickerRow,
  Screen,
  Section,
  Switch,
  Text,
  TextField,
} from '@/components/ui';
import { askQuestionSchema, type AskQuestionForm } from '@/constants/validation';
import { useCancerTypes, useMyCancer } from '@/hooks/useCancerInfo';
import { useAskQuestion } from '@/hooks/useCommunity';
import { useIsSignedIn } from '@/stores/authStore';
import { useCommunityStore } from '@/stores/communityStore';
import { showToast } from '@/stores/toastStore';
import { space } from '@/theme/tokens';
import { FORUM_CATEGORIES } from '@/types/question';

// Ask the community (redesign Phase 5, a sheet since Phase 18). Anonymous by default;
// the guard reminder is the footnote under the form. "Which cancer?" (Phase 21) starts on
// the cancer page it was opened from, else the person's own cancer.

const NO_CANCER = 'none';

const close = () => (router.canGoBack() ? router.back() : router.replace('/community'));

export default function AskScreen() {
  const signedIn = useIsSignedIn();
  const { cancer: fromPage } = useLocalSearchParams<{ cancer?: string }>();
  const myCancer = useMyCancer();
  const cancers = [...(useCancerTypes().data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const ask = useAskQuestion();
  const anonymousByDefault = useCommunityStore((state) => state.anonymousByDefault);
  const rememberAnonymous = useCommunityStore((state) => state.setAnonymousByDefault);
  const { control, handleSubmit, setValue, formState } = useForm<AskQuestionForm>({
    resolver: zodResolver(askQuestionSchema),
    defaultValues: {
      category: 'Symptoms',
      cancerTypeId: fromPage ?? myCancer?.id ?? NO_CANCER,
      title: '',
      content: '',
      isAnonymous: anonymousByDefault,
    },
  });

  // Populate the user's own cancer if `useCancerTypes()` resolves after initial mount.
  useEffect(() => {
    if (!fromPage && myCancer?.id && !formState.dirtyFields.cancerTypeId) {
      setValue('cancerTypeId', myCancer.id);
    }
  }, [fromPage, myCancer?.id, formState.dirtyFields.cancerTypeId, setValue]);

  if (!signedIn) {
    return (
      <Screen sheet={{ title: 'Ask a question', onCancel: close }}>
        <EmptyState
          icon="message"
          title="Sign in to ask a question"
          message="Questions and answers are saved to your account, and you can still post anonymously."
          action={{ label: 'Sign in', onPress: () => router.replace('/login') }}
        />
      </Screen>
    );
  }

  const onSubmit = handleSubmit((form) =>
    ask.mutate(
      {
        title: form.title.trim(),
        content: form.content.trim(),
        category: form.category,
        isAnonymous: form.isAnonymous,
        cancerTypeId: form.cancerTypeId === NO_CANCER ? null : form.cancerTypeId,
      },
      {
        onSuccess: () => {
          rememberAnonymous(form.isAnonymous);
          showToast('Question posted', 'success');
          close();
        },
        onError: (error) => showToast(`Couldn't post: ${error.message}`, 'error'),
      },
    ),
  );

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        sheet={{
          title: 'Ask a question',
          onCancel: close,
          done: { label: 'Post', onPress: onSubmit, loading: ask.isPending },
        }}>
        <Section>
          <Controller
            control={control}
            name="category"
            render={({ field }) => (
              <PickerRow
                label="Topic"
                value={field.value}
                onChange={field.onChange}
                options={FORUM_CATEGORIES.map((topic) => ({ value: topic, label: topic }))}
              />
            )}
          />
          <Controller
            control={control}
            name="cancerTypeId"
            render={({ field }) => (
              <PickerRow
                label="Which cancer?"
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: NO_CANCER, label: 'Not about one cancer' },
                  ...cancers.map((cancer) => ({ value: cancer.id, label: cancer.name })),
                ]}
              />
            )}
          />
        </Section>
        <Section>
          <Controller
            control={control}
            name="title"
            render={({ field, fieldState }) => (
              <TextField
                grouped
                label="Your question"
                placeholder="What would you like to ask?"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={fieldState.error?.message ?? null}
                maxLength={200}
              />
            )}
          />
          <Controller
            control={control}
            name="content"
            render={({ field, fieldState }) => (
              <TextField
                grouped
                label="Details"
                placeholder="Share what's going on, so people can answer well"
                multiline
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={fieldState.error?.message ?? null}
                maxLength={2000}
              />
            )}
          />
        </Section>
        <Controller
          control={control}
          name="isAnonymous"
          render={({ field }) => (
            <Section>
              <ListRow
                title="Post anonymously"
                subtitle={field.value ? 'Your name is hidden' : 'Your name is shown'}
                accessory={
                  <Switch
                    accessibilityLabel="Post anonymously"
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                }
              />
            </Section>
          )}
        />
        <Text variant="supporting" tone="muted" style={styles.footer}>
          Members answer from their own experience. Share experiences, not diagnoses. For anything
          urgent, call your doctor or a hotline in Help.
        </Text>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // A footnote under the groups, as iOS forms do.
  footer: { paddingHorizontal: space.xs },
});
