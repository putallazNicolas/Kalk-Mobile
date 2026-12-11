import { Alert, Platform } from 'react-native';

import { confirm } from '../../components/ConfirmDialog';

interface NativeConfirm {
  title: string;
  message: string;
  /** Label of the destructive button (P9: «Dejar de entrenar», «Quitar»). */
  confirmLabel: string;
}

/**
 * The native confirmation S12 §3 asks for: `Alert.alert` (iOS alert / Material dialog) with a destructive button and
 * «Cancelar». The web has no `Alert`, so there it falls back to the app's own dialog.
 */
export function confirmNative({ title, message, confirmLabel }: NativeConfirm): Promise<boolean> {
  if (Platform.OS === 'web') return confirm({ title, message, confirmLabel, destructive: true });
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
