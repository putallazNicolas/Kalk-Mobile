import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthScreen } from '../../components/account/AuthScreen';
import { KeyboardDock } from '../../components/account/KeyboardDock';
import {
  TransferBar,
  TransferCounter,
  TransferIcon,
  TransferList,
} from '../../components/account/TransferParts';
import { Icon } from '../../components/icons';
import { Text } from '../../components/Text';
import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { pendingInvite } from '../../lib/coach/pendingInvite';
import { useIsOnline } from '../../lib/sync/useIsOnline';
import { useSyncEngine, useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { transferTotal, transferView } from '../../lib/sync/transfer';
import { colors, radii, space, stroke } from '../../theme';

/** How long A4 waits before deciding that there is nothing to show (the engine may be one step behind). */
const SETTLE_MS = 1500;
/** How long it waits for the login to reach the engine before giving up and going to Hoy. */
const WAIT_MS = 5000;

/**
 * A4 · Pasando tus datos / Bajando tu cuenta / Listo (design/A4): the first upload and the first
 * download of the account, with the engine's real progress. It never blocks: "Ir a Hoy" leaves the
 * sync running. Reopening the app mid-transfer comes back here (`?reabierta=1`, from Hoy).
 */
export default function TransferRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ reabierta?: string }>();
  const engine = useSyncEngine();
  const snapshot = useSyncSnapshot();
  const online = useIsOnline();
  const repos = useRepositories();
  const { data: routineList } = useAsync(() => repos.routines.list(), []);
  const [seenTotal, setSeenTotal] = useState(0);
  const total = transferTotal(snapshot);
  if (total > seenTotal) setSeenTotal(total);

  const view = transferView({
    snapshot,
    online,
    reopened: params.reabierta === '1',
    seenTotal,
    routines: routineList?.length ?? 0,
  });
  const phase = view.phase;
  const merged = view.phase === 'done' && view.merged;

  function leave() {
    if (merged) void engine.acknowledgeMerged().catch(() => undefined);
    if (router.canDismiss()) router.dismissAll();
    // A student who came to get an account to accept an invite goes back to it (design/S12 P3).
    const code = pendingInvite.get();
    if (code) {
      pendingInvite.clear();
      router.replace({ pathname: '/profe/aceptar', params: { codigo: code } });
      return;
    }
    router.replace('/');
  }
  const leaveNow = useRef(leave);
  useEffect(() => {
    leaveNow.current = leave;
  });

  // Nothing to move, or the login never arrived: straight to Hoy (after a moment, so a refresh that
  // lands between two steps of the login does not throw the screen away).
  useEffect(() => {
    if (phase !== 'nothing' && phase !== 'waiting') return;
    const timer = setTimeout(() => leaveNow.current(), phase === 'nothing' ? SETTLE_MS : WAIT_MS);
    return () => clearTimeout(timer);
  }, [phase, leaveNow]);

  // The "se juntaron" mark goes away once it was shown, even if they leave with the back gesture.
  useEffect(() => {
    if (!merged) return;
    return () => {
      void engine.acknowledgeMerged().catch(() => undefined);
    };
  }, [merged, engine]);

  if (view.phase === 'waiting' || view.phase === 'nothing')
    return (
      <AuthScreen gutter={24} topSpace={40}>
        {null}
      </AuthScreen>
    );

  if (view.phase === 'done')
    return (
      <AuthScreen
        gutter={24}
        topSpace={58}
        footer={
          <KeyboardDock gutter={24} gap={12}>
            <AuthButton title="Empezar" onPress={leave} />
          </KeyboardDock>
        }
      >
        <View style={styles.body}>
          <View style={styles.doneBadge} accessibilityElementsHidden importantForAccessibility="no">
            <Icon name="check" size={34} color="onAccent" strokeWidth={3.2} />
          </View>
          <Text variant="gateTitle" accessibilityRole="header">
            {view.title}
          </Text>
          <Text variant="body" color="textBody">
            {view.lead}
          </Text>
          <TransferList rows={view.rows} paused={false} />
          {view.note ? (
            <Text variant="authHint" color="textTertiary">
              {view.note}
            </Text>
          ) : null}
        </View>
      </AuthScreen>
    );

  const upload = view.kind === 'upload';
  return (
    <AuthScreen
      gutter={24}
      topSpace={40}
      footer={
        <KeyboardDock gutter={24} gap={10}>
          <Text variant="authHint" color="textTertiary">
            {upload
              ? 'Podés usar la app mientras: sigue en segundo plano. Si entrenás ahora, lo nuevo sube al final.'
              : 'Tarda segundos. Podés ir a Hoy mientras.'}
          </Text>
          <AuthButton variant="secondary" title="Ir a Hoy" onPress={leave} />
        </KeyboardDock>
      }
    >
      <View style={styles.body}>
        <TransferIcon name={upload ? 'cloudUp' : 'trayDown'} paused={view.paused} />
        <Text variant="gateTitle" accessibilityRole="header">
          {view.title}
        </Text>
        <Text variant="body" color="textBody">
          {view.lead}
        </Text>
        {view.counter ? (
          <TransferCounter current={view.counter.current} total={view.counter.total} />
        ) : null}
        <TransferBar progress={view.progress} tone={view.paused ? 'paused' : 'accent'} />
        {view.notice ? (
          <View style={styles.notice} accessibilityRole="alert">
            <Icon name="cloudOff" size={20} color="record" />
            <Text variant="authNote" color="textBody" style={styles.noticeText}>
              {view.notice}
            </Text>
          </View>
        ) : null}
        <TransferList rows={view.rows} paused={view.paused} />
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: 18 },
  doneBadge: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingVertical: space.md,
    paddingHorizontal: 14,
    borderRadius: space.md,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.recordBorderFaint,
  },
  noticeText: { flex: 1 },
});
