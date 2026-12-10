import type { SyncSnapshot } from '@gym/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AccountCard, AccountRow } from '../../components/account/AccountRow';
import { AuthButton } from '../../components/account/AuthButton';
import { AuthScreen } from '../../components/account/AuthScreen';
import { Icon } from '../../components/icons';
import { PressableScale } from '../../components/PressableScale';
import { Text } from '../../components/Text';
import { signOut } from '../../lib/account/accountFlows';
import { ask } from '../../lib/account/ask';
import { androidLook } from '../../lib/account/platformLook';
import { ACCOUNTS_AVAILABLE } from '../../lib/account/config';
import { PRIVACY_URL } from '../../lib/account/constants';
import { syncSummary } from '../../lib/account/syncStatus';
import { tokenStore } from '../../lib/account/tokenStore';
import { configVersion } from '../../lib/appVersion';
import { useReadSnapshot, useSyncEngine, useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { colors, radii, space } from '../../theme';

/** Back to the start after the phone was wiped: A1 per S11. */
function leaveAfterWipe(router: ReturnType<typeof useRouter>) {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/cuenta/bienvenida');
}

/** Cuenta (design/A6): email, sync state, privacy, sign out and delete. Export/import are not here. */
export default function CuentaRoute() {
  const router = useRouter();
  const engine = useSyncEngine();
  const read = useReadSnapshot();
  const snapshot = useSyncSnapshot();
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void tokenStore.load().then((s) => alive && setEmail(s?.user.email ?? null));
      return () => {
        alive = false;
      };
    }, []),
  );

  // `getSnapshot` of the engine knows nothing of the web preview's fake snapshot; this one does.
  const flow = {
    getSnapshot: read,
    logout: (options?: { force?: boolean }) => engine.logout(options),
    syncNow: () => engine.syncNow(),
  };

  async function onSignOut() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await signOut(flow, {
        plain: () =>
          ask({
            title: '¿Cerrar sesión?',
            message: 'Tus datos quedan en tu cuenta. Al volver a entrar, los recuperás.',
            confirmLabel: 'Cerrar sesión',
            destructive: true,
          }),
        pending: (count) =>
          ask({
            title: `Quedan ${count === 1 ? '1 cambio' : `${count} cambios`} sin subir`,
            message:
              'Si cerrás sesión ahora, se pierden: todavía no llegaron a tu cuenta. Conectate y esperá a que suban.',
            cancelLabel: 'Esperar',
            confirmLabel: 'Cerrar sesión igual',
            destructive: true,
          }),
      });
      if (result === 'signedOut') leaveAfterWipe(router);
    } finally {
      setBusy(false);
    }
  }

  if (!snapshot.hasAccount) {
    return (
      <AuthScreen onBack={() => router.back()} barTitle="Cuenta" topSpace={0}>
        <Header />
        <Text variant="authBody" color="textBody" style={styles.noAccount}>
          {ACCOUNTS_AVAILABLE
            ? 'Todavía no tenés cuenta. Creala para tener tus entrenos respaldados.'
            : 'Las cuentas todavía no están disponibles. Tus entrenos siguen guardados en este teléfono.'}
        </Text>
        {ACCOUNTS_AVAILABLE ? (
          <View style={styles.cta}>
            <AuthButton title="Crear cuenta" onPress={() => router.push('/cuenta/bienvenida')} />
          </View>
        ) : null}
      </AuthScreen>
    );
  }

  const summary = syncSummary(snapshot);
  return (
    <AuthScreen onBack={() => router.back()} barTitle="Cuenta" topSpace={0}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Header />
        <AccountCard>
          <AccountRow title="Email" detail={email ?? '—'} />
          <AccountRow
            divider
            title={
              <View style={styles.syncTitle}>
                <SyncIcon snapshot={snapshot} tone={summary.tone} />
                <Text
                  variant="accountRowTitle"
                  style={styles.syncText}
                  numberOfLines={2}
                  accessibilityLiveRegion="polite"
                >
                  {summary.title}
                </Text>
              </View>
            }
            detail={summary.detail}
            accessibilityLabel={summary.title}
            trailing={
              snapshot.status === 'error' ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="Reintentar"
                  onPress={() => void engine.syncNow().catch(() => undefined)}
                  style={styles.retry}
                >
                  <Text variant="authSmallButton">Reintentar</Text>
                </PressableScale>
              ) : null
            }
          />
        </AccountCard>
        {snapshot.status === 'pendiente' || snapshot.status === 'sinSeñal' ? (
          <View style={styles.syncNow}>
            <AuthButton
              title="Sincronizar ahora"
              variant="secondary"
              onPress={() => void engine.syncNow().catch(() => undefined)}
            />
          </View>
        ) : null}

        <Text variant="label" style={styles.section}>
          PRIVACIDAD
        </Text>
        <AccountCard>
          <AccountRow
            title="Política de privacidad"
            trailing={<Icon name="external" size={18} color="textDisabled" />}
            onPress={() => void openBrowserAsync(PRIVACY_URL)}
          />
        </AccountCard>

        <View style={styles.danger}>
          <AccountCard>
            <AccountRow title="Cerrar sesión" onPress={() => void onSignOut()} />
            <AccountRow
              divider
              danger
              title="Borrar cuenta"
              onPress={() => router.push('/cuenta/borrar')}
            />
          </AccountCard>
        </View>
        <Text variant="authHint" color="textTertiary" style={styles.version}>
          {`Kalk ${configVersion()} · beta`}
        </Text>
      </ScrollView>
    </AuthScreen>
  );
}

function Header() {
  // Android draws the title in the top bar (AuthScreen `barTitle`), not big in the content.
  if (androidLook) return null;
  return (
    <Text variant="displayL" accessibilityRole="header" style={styles.title}>
      Cuenta
    </Text>
  );
}

function SyncIcon({
  snapshot,
  tone,
}: {
  snapshot: SyncSnapshot;
  tone: 'ok' | 'waiting' | 'error';
}) {
  if (tone === 'error') return <Icon name="alert" size={18} color="danger" />;
  if (snapshot.status === 'sinSeñal')
    return <Icon name="cloudOff" size={18} color="textDisabled" />;
  return <Icon name="cloud" size={18} color={tone === 'ok' ? 'success' : 'textDisabled'} />;
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, paddingBottom: space.xxl },
  title: { marginBottom: 14 },
  noAccount: { marginTop: space.sm },
  cta: { marginTop: space.lg },
  section: { marginTop: 20, marginBottom: 10 },
  syncNow: { marginTop: 14 },
  danger: { marginTop: 20 },
  syncTitle: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  syncText: { flex: 1, color: colors.textPrimary },
  retry: {
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radii.md,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  version: { marginTop: 14 },
});
