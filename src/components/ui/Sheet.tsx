import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radii, space } from '@/theme/tokens';
import { useDesign } from '@/theme/useTheme';

import { Button } from './Button';
import { Text } from './Text';

type SheetProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
};

/** A bottom sheet over a dimmed screen: details for one item, closed with a button or the backdrop. */
export function Sheet({ visible, onClose, title, children }: SheetProps) {
  const { palette } = useDesign();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? 'fade' : 'slide'}
      onRequestClose={onClose}
      statusBarTranslucent>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${title}`}
          onPress={onClose}
          style={styles.backdrop}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: palette.surface, paddingBottom: insets.bottom + space.lg },
          ]}>
          <View style={[styles.handle, { backgroundColor: palette.border }]} />
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text variant="heading" accessibilityRole="header">
              {title}
            </Text>
            {children}
          </ScrollView>
          <View style={styles.footer}>
            <Button title="Close" variant="secondary" onPress={onClose} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(21, 17, 31, 0.5)' },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: radii.panel,
    borderTopRightRadius: radii.panel,
    paddingTop: space.sm,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: radii.round },
  content: { paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.md },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md },
});
