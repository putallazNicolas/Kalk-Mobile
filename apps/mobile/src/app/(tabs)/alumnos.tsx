import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  Button,
  ErrorState,
  Icon,
  LoadingState,
  ScreenContainer,
  ScreenHeader,
  Text,
} from '../../components';
import { AuthNotice } from '../../components/account/AuthNotice';
import { InviteList } from '../../components/coach/InviteList';
import { SignalNotice } from '../../components/coach/SignalNotice';
import { useCoach } from '../../lib/coach/CoachProvider';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { useInvites } from '../../lib/coach/useInvites';
import { useNow } from '../../lib/useNow';
import { colors, radii, space, stroke } from '../../theme';

/**
 * Alumnos (design/S12 P1 «vacío», P2 «invitaciones»): for now the students as simple rows and the
 * invites; the full StudentList (week summary, search) comes with the follow-up PR.
 */
export default function AlumnosScreen() {
  const router = useRouter();
  const { client } = useCoach();
  const now = useNow(60_000);
  const invites = useInvites();
  const links = useCoachLoad('links', () => client.listLinks());
  // Refetch when coming back (from InviteScreen, or from another tab); the first focus is the mount.
  const mounted = useRef(false);
  const reloadInvites = invites.reload;
  const reloadLinks = links.reload;
  useFocusEffect(
    useCallback(() => {
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      reloadInvites();
      reloadLinks();
    }, [reloadInvites, reloadLinks]),
  );

  const students = links.view?.data.asCoach ?? null;
  const list = invites.invites;
  const loaded = students !== null && list !== null;
  const stale = (links.view?.stale ?? false) || (invites.view?.stale ?? false);
  const fetchedAt = invites.view?.fetchedAt ?? links.view?.fetchedAt;
  const failure = invites.failure ?? links.failure;

  if (!loaded && (invites.loading || links.loading) && !failure)
    return (
      <ScreenContainer>
        <LoadingState />
      </ScreenContainer>
    );

  if (!loaded)
    return (
      <ScreenContainer>
        <ScreenHeader title="Alumnos" />
        {failure === 'offline' ? (
          <AuthNotice
            text="Sin señal. Los alumnos se bajan de internet; probá cuando vuelva."
            actionLabel="Reintentar"
            onAction={() => {
              invites.reload();
              links.reload();
            }}
          />
        ) : failure === 'unauthorized' ? (
          <AuthNotice
            text="Para tener alumnos necesitás una cuenta."
            actionLabel="Crear cuenta"
            onAction={() => router.push('/cuenta/email')}
          />
        ) : (
          <ErrorState
            message="No pudimos cargar tus alumnos."
            onRetry={() => {
              invites.reload();
              links.reload();
            }}
          />
        )}
      </ScreenContainer>
    );

  const empty = students.length === 0 && list.length === 0;
  const invite = () => router.push('/profe/invitar');

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader title="Alumnos" />
        {stale && fetchedAt ? (
          <View style={styles.gap}>
            <SignalNotice
              nowMs={now}
              fetchedAt={fetchedAt}
              onRetry={() => {
                invites.reload();
                links.reload();
              }}
            />
          </View>
        ) : null}

        {empty ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Icon name="students" size={34} color="textSecondary" />
            </View>
            <Text variant="title" style={styles.center}>
              Todavía no tenés alumnos
            </Text>
            <Text variant="authBody" color="textBody" style={styles.center}>
              Invitá al primero con un código o un link. Cuando acepte, aparece acá.
            </Text>
            <Button
              title="Invitar alumno"
              accessibilityLabel="+ Invitar alumno"
              icon="add"
              size="lg"
              onPress={invite}
              style={styles.emptyCta}
            />
          </View>
        ) : (
          <>
            {students.length > 0 ? (
              <>
                <Text variant="label" style={styles.section}>
                  ALUMNOS
                </Text>
                <View style={styles.card}>
                  {students.map((link, i) => (
                    <View key={link.id} style={[styles.student, i > 0 && styles.divider]}>
                      <Text variant="bodyStrong" numberOfLines={1}>
                        {link.other.displayName}
                      </Text>
                      <Text variant="caption" numberOfLines={1}>
                        {link.other.email}
                      </Text>
                    </View>
                  ))}
                </View>
              </>
            ) : null}
            {list.length > 0 ? (
              <>
                <Text variant="label" style={styles.section}>
                  INVITACIONES
                </Text>
                <InviteList
                  nowMs={now}
                  invites={list}
                  busyId={invites.busyId}
                  onRenew={(i) => void invites.renew(i)}
                  onCancel={(i) => void invites.cancel(i)}
                />
                <Text variant="hint" color="textTertiary" style={styles.footnote}>
                  Una pendiente se puede cancelar deslizándola. Al vencer, el código deja de servir;
                  «Renovar» genera uno nuevo para la misma persona.
                </Text>
              </>
            ) : null}
            {invites.actionFailure ? (
              <Text variant="authNote" color="danger" style={styles.gap}>
                {invites.actionFailure === 'offline'
                  ? 'Sin señal: no se pudo hacer. Probá cuando vuelva.'
                  : 'No pudimos hacerlo. Probá de nuevo.'}
              </Text>
            ) : null}
            <Button
              title="+ Nueva invitación"
              variant="secondary"
              size="lg"
              onPress={invite}
              style={styles.cta}
            />
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
  gap: { marginBottom: space.md },
  section: { marginTop: space.lg, marginBottom: space.sm },
  center: { textAlign: 'center' },
  emptyCta: { marginTop: space.sm },
  empty: { alignItems: 'center', gap: space.md, paddingTop: 72 },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  student: { paddingHorizontal: 14, paddingVertical: space.md, gap: 2 },
  divider: { borderTopWidth: stroke.hairline, borderTopColor: colors.divider },
  footnote: { marginTop: space.sm },
  cta: { marginTop: space.lg },
});
