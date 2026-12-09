import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthScreen } from '../../components/account/AuthScreen';
import { KeyboardDock } from '../../components/account/KeyboardDock';
import { Icon } from '../../components/icons';
import { Text } from '../../components/Text';
import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { appleSignIn, GUEST_ALLOWANCE } from '../../lib/account/constants';
import { formatWeekdayShort } from '../../lib/format';
import { useSyncEngine, useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { colors, radii, stroke } from '../../theme';

/** Most check boxes drawn: 44 pt each, they must fit the width. */
const MAX_BOXES = 6;
const LIST_SIZE = 3;

/**
 * AccountGate (design/A7 phones 3 and 5): the polite ask when the allowance of workouts without
 * an account is used. `?variant=senal` is "Volvió la señal": the 4th was started offline. Nothing
 * here blocks a workout that is already running; "Ahora no" goes back to Hoy.
 */
export default function AccountGateRoute() {
  const router = useRouter();
  const { variant } = useLocalSearchParams<{ variant?: string }>();
  const engine = useSyncEngine();
  const snapshot = useSyncSnapshot();
  const repos = useRepositories();
  const { data: recent } = useAsync(() => repos.workouts.listFinished({ limit: LIST_SIZE }), []);
  const signalBack = variant === 'senal';
  const used = Math.max(snapshot.guestWorkoutsUsed, GUEST_ALLOWANCE);

  /** Answered: the "Volvió la señal" ask is not repeated. */
  function answered() {
    if (snapshot.pendingAccountGate)
      void engine.setPendingAccountGate(false).catch(() => undefined);
  }

  function later() {
    answered();
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
  }

  function withEmail() {
    answered();
    router.push('/cuenta/email');
  }

  return (
    <AuthScreen
      glow
      gutter={24}
      topSpace={40}
      footer={
        <KeyboardDock gutter={24} gap={12}>
          {appleSignIn ? (
            <AuthButton variant="apple" title="Continuar con Apple" onPress={withEmail} />
          ) : null}
          <AuthButton title="Continuar con email" icon="mail" onPress={withEmail} />
          <Pressable accessibilityRole="button" onPress={later} style={styles.later}>
            <Text variant="authLink" color="textBody">
              Ahora no
            </Text>
          </Pressable>
        </KeyboardDock>
      }
    >
      <View style={styles.body}>
        <View style={styles.boxes} accessibilityLabel={`${used} entrenos sin cuenta`} accessible>
          {Array.from({ length: Math.min(used, MAX_BOXES) }, (_, i) => (
            <View key={i} style={styles.box}>
              <Icon name="check" size={20} color="success" strokeWidth={3.2} />
            </View>
          ))}
        </View>
        <Text variant="gateTitle" accessibilityRole="header">
          {signalBack ? 'Volvió la señal' : 'Para seguir,\ncreá tu cuenta'}
        </Text>
        <Text variant="authLead" color="textBody">
          {signalBack
            ? `Hiciste ${used} entrenos sin cuenta. Creá tu cuenta para guardarlos y seguir: suben los ${used}.`
            : `Ya hiciste tus ${GUEST_ALLOWANCE} entrenos sin cuenta. Se guardan en tu cuenta apenas la crees: no perdés nada. Es gratis y lleva un minuto.`}
        </Text>
        {recent && recent.length > 0 ? (
          <View style={styles.list}>
            {recent.map((w, i) => {
              const started = new Date(w.startedAt);
              return (
                <View key={w.id} style={[styles.row, i > 0 && styles.rowBorder]}>
                  <Text variant="bodyM" style={styles.rowName} numberOfLines={1}>
                    {w.name}
                  </Text>
                  <Text variant="caption">
                    {`${formatWeekdayShort(started)} ${started.getDate()}`}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: 22 },
  boxes: { flexDirection: 'row', gap: 6 },
  box: {
    width: 44,
    height: 44,
    borderRadius: radii.md + 2,
    backgroundColor: colors.surface,
    borderWidth: stroke.regular,
    borderColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { borderRadius: radii.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  row: {
    height: 44,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.divider },
  rowName: { flex: 1 },
  later: { height: 48, alignItems: 'center', justifyContent: 'center' },
});
