import { useLocalSearchParams, useRouter } from 'expo-router';
import type { CoachLink } from '@gym/core';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { PressableScale } from '../../components/PressableScale';
import { AuthNotice } from '../../components/account/AuthNotice';
import { AuthScreen } from '../../components/account/AuthScreen';
import { Avatar } from '../../components/coach/Avatar';
import { SignalNotice } from '../../components/coach/SignalNotice';
import { LoadingState } from '../../components/LoadingState';
import { Text } from '../../components/Text';
import { confirm } from '../../components/ConfirmDialog';
import { Toast } from '../../components/Toast';
import { androidLook } from '../../lib/account/platformLook';
import { useCoach } from '../../lib/coach/CoachProvider';
import { forgetCoach, rememberCoach } from '../../lib/coach/cutNotice';
import { joinNames, sinceLabel } from '../../lib/coach/inviteFormat';
import { firstNameOf } from '../../lib/coach/names';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { useRepositories } from '../../data/DataProvider';
import { useFocusAsync } from '../../data/useFocusAsync';
import { useSyncEngine } from '../../lib/sync/SyncProvider';
import { useNow } from '../../lib/useNow';
import { colors, radii, space, stroke } from '../../theme';

/** MyCoaches (design/S12 P9 «Mis profes»): the coaches this person trains with. «Dejar» comes later. */
export default function MyCoachesRoute() {
  const router = useRouter();
  const { client, cache } = useCoach();
  const engine = useSyncEngine();
  const repos = useRepositories();
  const [failure, setFailure] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // The programs each coach built, to say what stays with the person (their name stays on them).
  const local = useFocusAsync(() => repos.routines.list({ includeArchived: true }));
  const params = useLocalSearchParams<{ nuevo?: string }>();
  const now = useNow(60_000);
  const load = useCoachLoad('links', () => client.listLinks());
  const [toast, setToast] = useState(params.nuevo ? params.nuevo : null);
  const coaches = load.view?.data.asStudent ?? null;
  const programsOf = (name: string) =>
    (local.data ?? []).filter((r) => r.authorName === name && !r.archived).map((r) => r.name);

  // Keep the remembered list current while this screen is fresh (a cut by the coach is detected there).
  const known = load.view && !load.view.stale ? load.view.data.asStudent : null;
  useEffect(() => {
    for (const k of known ?? [])
      void rememberCoach({ userId: k.other.userId, name: k.other.displayName });
  }, [known]);

  async function leave(link: CoachLink) {
    const name = link.other.displayName;
    const first = firstNameOf(name);
    const programs = programsOf(name);
    const stays =
      programs.length === 0
        ? 'Lo que armó para vos queda en tu teléfono como tuyo, y lo podés editar.'
        : programs.length === 1
          ? `«${programs[0] ?? ''}» queda en tu teléfono como rutina tuya, y la podés editar.`
          : `${joinNames(programs.map((p) => `«${p}»`))} quedan en tu teléfono como rutinas tuyas, y las podés editar.`;
    const yes = await confirm({
      title: `¿Dejar de entrenar con ${first}?`,
      message: `${first} deja de ver tus entrenos desde ahora. ${stays}`,
      confirmLabel: 'Dejar',
      destructive: true,
    });
    if (!yes) return;
    setFailure(null);
    setBusyId(link.id);
    const result = await client.cutLink(link.id);
    setBusyId(null);
    if (!result.ok && result.reason !== 'not_found') {
      setFailure(
        result.reason === 'offline'
          ? 'Sin señal: no pudimos dejar a este profe. Probá cuando vuelva.'
          : 'No pudimos dejar a este profe. Probá de nuevo.',
      );
      return;
    }
    // Left on purpose: no «dejó de ser tu profe» notice later.
    await forgetCoach(link.other.userId);
    cache.invalidate();
    load.reload();
    // Pulls the programs that just became the person's own.
    void engine.syncNow().catch(() => undefined);
    setToast(null);
  }

  return (
    <AuthScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/perfil'))}
      barTitle="Mis profes"
      topSpace={0}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        {androidLook ? null : (
          <Text variant="displayL" accessibilityRole="header">
            Mis profes
          </Text>
        )}
        {load.view?.stale ? (
          <SignalNotice fetchedAt={load.view.fetchedAt} onRetry={load.reload} nowMs={now} />
        ) : null}
        {coaches === null ? (
          load.loading ? (
            <LoadingState />
          ) : load.failure === 'offline' ? (
            <AuthNotice
              text="Sin señal. Tus profes se bajan de internet; probá cuando vuelva."
              actionLabel="Reintentar"
              onAction={load.reload}
            />
          ) : load.failure === 'unauthorized' ? (
            <Text variant="authBody" color="textBody">
              Entrá a tu cuenta para ver tus profes.
            </Text>
          ) : (
            <AuthNotice
              text="No pudimos cargar tus profes. Probá de nuevo."
              actionLabel="Reintentar"
              onAction={load.reload}
            />
          )
        ) : coaches.length === 0 ? (
          <View style={styles.gap}>
            <Text variant="authBody" color="textBody">
              Todavía no entrenás con ningún profe. Si te pasaron un código, ponelo acá.
            </Text>
            <AuthButton
              title="Tengo un código"
              variant="secondary"
              onPress={() => router.push('/profe/codigo')}
            />
          </View>
        ) : (
          <View style={styles.card}>
            {coaches.map((link, i) => (
              <View key={link.id} style={[styles.row, i > 0 && styles.divider]}>
                <View style={styles.rowTexts}>
                  <View style={styles.nameLine}>
                    <Avatar name={link.other.displayName} size={32} />
                    <Text
                      variant="bodyStrong"
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={styles.flex}
                    >
                      {link.other.displayName}
                    </Text>
                  </View>
                  <Text variant="caption" numberOfLines={1}>
                    {[sinceLabel(link.consentAt), programsOf(link.other.displayName)[0]]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`Dejar a ${link.other.displayName}`}
                  disabled={busyId !== null}
                  onPress={() => void leave(link)}
                  style={styles.leave}
                >
                  <Text variant="buttonS" color="danger">
                    {busyId === link.id ? 'Dejando…' : 'Dejar'}
                  </Text>
                </PressableScale>
              </View>
            ))}
          </View>
        )}
        {failure ? (
          <Text variant="authNote" color="danger">
            {failure}
          </Text>
        ) : null}
      </ScrollView>
      {toast !== null ? (
        <Toast message={`Ahora entrenás con ${toast}`} onDismiss={() => setToast(null)} />
      ) : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md, paddingBottom: space.xxl },
  gap: { gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 14 },
  rowTexts: { flex: 1, gap: space.xs },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  leave: {
    paddingHorizontal: 14,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: stroke.regular,
    borderColor: colors.danger,
  },
  divider: { borderTopWidth: stroke.hairline, borderTopColor: colors.divider },
});
