import { useIsSignedIn } from '@/stores/authStore';
import { showToast } from '@/stores/toastStore';

import {
  useBookmarkedQuestions,
  useBookmarkedResources,
  useToggleQuestionBookmark,
  useToggleResourceBookmark,
} from './useBookmarks';
import type { Question } from '@/types/question';
import type { Resource } from '@/types/resource';

// Screen-level bookmark helpers: "is it saved?", and a toggle that shows the same
// messages as the Flutter screens. Guests are asked to sign in instead (Flutter
// silently failed and said "removed").

function useGuard() {
  const signedIn = useIsSignedIn();
  return (action: () => void) => {
    if (!signedIn) {
      showToast('Sign in to save items to your profile', 'info');
      return;
    }
    action();
  };
}

export function useResourceBookmarks() {
  const query = useBookmarkedResources();
  const saved = query.data ?? [];
  const { toggle, isPending } = useToggleResourceBookmark();
  const guard = useGuard();
  const isSaved = (resource: Resource) => saved.some((item) => item.id === resource.id);
  return {
    saved,
    isSaved,
    toggle: (resource: Resource) =>
      guard(() => {
        if (query.isPending || isPending) return;
        toggle(resource, {
          onSuccess: (nowSaved) =>
            showToast(nowSaved ? 'Resource saved' : 'Removed from saved', nowSaved ? 'success' : 'info'),
        });
      }),
  };
}

export function useQuestionBookmarks() {
  const query = useBookmarkedQuestions();
  const saved = query.data ?? [];
  const { toggle, isPending } = useToggleQuestionBookmark();
  const guard = useGuard();
  const isSaved = (question: Question) => saved.some((item) => item.id === question.id);
  return {
    saved,
    isSaved,
    toggle: (question: Question) =>
      guard(() => {
        if (query.isPending || isPending) return;
        toggle(question, {
          onSuccess: (nowSaved) =>
            showToast(nowSaved ? 'Question saved' : 'Removed from saved', nowSaved ? 'success' : 'info'),
        });
      }),
  };
}
