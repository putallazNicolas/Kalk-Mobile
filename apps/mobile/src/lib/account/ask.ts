import { Alert, Platform } from 'react-native';

import { confirm } from '../../components/ConfirmDialog';

export interface AskOptions {
  title: string;
  message?: string;
  cancelLabel?: string;
  confirmLabel: string;
  destructive?: boolean;
}

/**
 * A yes/no question: the system alert on iPhone and Android, which is what design/A6 draws (iOS
 * alert, Material dialog). The web preview has no native alert that can be photographed, so it
 * uses the app's own dialog. True = the confirm button.
 */
export function ask(options: AskOptions): Promise<boolean> {
  if (Platform.OS === 'web') return confirm(options);
  return new Promise((resolve) => {
    Alert.alert(
      options.title,
      options.message,
      [
        { text: options.cancelLabel ?? 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        {
          text: options.confirmLabel,
          style: options.destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
