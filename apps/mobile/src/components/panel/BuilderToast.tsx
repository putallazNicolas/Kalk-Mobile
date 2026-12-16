import { Pressable, StyleSheet, View } from 'react-native';

import type { BuilderToast as ToastState } from '../../lib/panel/useBuilder';
import { colors, radii, space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

/** «Copiado: Torso A» with «Deshacer» (design/W4): every action says what it did and can be undone. */
export function BuilderToast({ toast, onUndo }: { toast: ToastState | null; onUndo: () => void }) {
  if (!toast) return null;
  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.toast} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Icon name="check" size={18} color={toast.undo ? 'success' : 'textSecondary'} />
        <Text variant="bodyM" numberOfLines={2} style={styles.text}>
          {toast.text}
        </Text>
        {toast.undo ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Deshacer"
            onPress={onUndo}
            style={styles.undo}
          >
            <Text variant="authRowTitle">Deshacer</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 56, alignItems: 'center', zIndex: 40 },
  toast: {
    maxWidth: 640,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingLeft: 18,
    paddingRight: 8,
    height: 52,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  text: { flexShrink: 1 },
  undo: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
