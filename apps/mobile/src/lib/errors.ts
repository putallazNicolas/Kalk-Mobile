import { WorkoutOnlyInAccountError } from '@gym/core';
import { Alert } from 'react-native';

/** What an edit of a workout that is only in the account says (design/A4, S11): never a crash. */
export const ONLY_IN_ACCOUNT_TEXT =
  'Este entreno está en tu cuenta y todavía no se bajó. Abrilo con señal para editarlo.';

/** Runs a mutation; on failure shows an alert and resolves undefined. */
export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof WorkoutOnlyInAccountError) {
      Alert.alert('Todavía en la nube', ONLY_IN_ACCOUNT_TEXT);
      return undefined;
    }
    Alert.alert('No se pudo completar', e instanceof Error ? e.message : 'Probá de nuevo.');
    return undefined;
  }
}
