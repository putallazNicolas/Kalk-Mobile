import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import {
  Button,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  ScreenContainer,
  ScreenHeader,
  Text,
} from '../../components';
import { AuthNotice } from '../../components/account/AuthNotice';
import { InviteList } from '../../components/coach/InviteList';
import { SignalNotice } from '../../components/coach/SignalNotice';
import { StudentRow } from '../../components/coach/StudentRow';
import { WeekSummary } from '../../components/coach/WeekSummary';
import { PanelEmpty } from '../../components/panel/PanelEmpty';
import { PanelSection } from '../../components/panel/PanelSection';
import { useCoach } from '../../lib/coach/CoachProvider';
import { usePanelMode } from '../../lib/panel/mode';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import {
  filterStudents,
  SEARCH_FROM,
  sortStudents,
  weekStartIso,
  weekSummary,
} from '../../lib/coach/students';
import { useInvites } from '../../lib/coach/useInvites';
import { androidLook } from '../../lib/account/platformLook';
import { useNow } from '../../lib/useNow';
import { colors, inputType, radii, space } from '../../theme';

/**
 * Alumnos (design/S12 P1 «vacío», P2 «invitaciones», P4 «Mis alumnos»): the week summary, the
 * students (fewest workouts this week first), a search past 10, and the pending invites below.
 */
function PhoneAlumnos() {
  const router = useRouter();
  const { client } = useCoach();
  const now = useNow(60_000);
  const invites = useInvites();
  const weekStart = weekStartIso(new Date(now));
  const links = useCoachLoad(`students:${weekStart}`, () => client.students(weekStart));
  const [query, setQuery] = useState('');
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

  const students = links.view?.data.students ?? null;
  const sorted = useMemo(() => sortStudents(students ?? []), [students]);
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
  const shown = filterStudents(sorted, query);
  const invite = () => router.push('/profe/invitar');

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={[styles.content, androidLook && styles.androidPad]}
        showsVerticalScrollIndicator={false}
      >
        {androidLook ? (
          <Text variant="appBarTitle" accessibilityRole="header" style={styles.androidTitle}>
            Alumnos
          </Text>
        ) : (
          <ScreenHeader
            title="Alumnos"
            right={<IconButton round glyph="+" label="Invitar alumno" onPress={invite} />}
          />
        )}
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
                <WeekSummary {...weekSummary(students)} />
                {students.length > SEARCH_FROM ? (
                  <View style={styles.search}>
                    <Icon name="search" size={18} color="textSecondary" />
                    <TextInput
                      value={query}
                      onChangeText={setQuery}
                      placeholder={`Buscar entre ${students.length} alumnos`}
                      placeholderTextColor={colors.textDisabled}
                      accessibilityLabel="Buscar alumno"
                      selectionColor={colors.accent}
                      autoCorrect={false}
                      style={styles.searchInput}
                    />
                  </View>
                ) : null}
                {shown.length > 0 ? (
                  <View style={styles.card}>
                    {shown.map((s, i) => (
                      <StudentRow
                        key={s.userId}
                        student={s}
                        nowMs={now}
                        first={i === 0}
                        onPress={() => router.push(`/alumno/${s.userId}`)}
                      />
                    ))}
                  </View>
                ) : (
                  <Text variant="bodyS" color="textBody" style={styles.center}>
                    Nadie se llama así entre tus alumnos.
                  </Text>
                )}
                <Text variant="hint" color="textTertiary" style={styles.footnote}>
                  Primero, quien entrenó menos esta semana. Los puntos son sus entrenos de la semana
                  sobre los del programa.
                </Text>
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
      {androidLook && !empty ? (
        <View style={styles.fab}>
          <Button
            title="Invitar"
            accessibilityLabel="Invitar alumno"
            icon="add"
            size="lg"
            fullWidth={false}
            onPress={invite}
          />
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
  androidPad: { paddingBottom: 96 },
  gap: { marginBottom: space.md },
  androidTitle: { paddingTop: space.md, paddingBottom: space.lg },
  fab: { position: 'absolute', right: space.lg, bottom: space.lg },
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
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: space.md,
  },
  searchInput: { flex: 1, color: colors.textPrimary, ...inputType.bodyInput, padding: 0 },
  footnote: { marginTop: space.sm },
  cta: { marginTop: space.lg },
});

/** At 1024 or more on the web this is the panel's student list (placeholder until W2); else the phone tab. */
export default function AlumnosScreen() {
  return usePanelMode() === 'panel' ? <PanelAlumnos /> : <PhoneAlumnos />;
}

/** The panel's student list: the empty state of design/W5 when the coach has no students yet. */
function PanelAlumnos() {
  const { client } = useCoach();
  const router = useRouter();
  const weekStart = useMemo(() => weekStartIso(new Date()), []);
  const students = useCoachLoad(`students:${weekStart}`, () => client.students(weekStart));
  const none = students.view !== null && students.view.data.students.length === 0;
  return (
    <PanelSection
      eyebrow="Esta semana"
      title="Alumnos"
      fallback="/"
      empty={
        none ? (
          <PanelEmpty
            icon="students"
            title="Todavía no tenés alumnos"
            text="Invitá al primero con un código o un link. Mientras tanto, podés ir armando tus programas."
            actions={[
              {
                title: 'Invitar alumno',
                icon: 'add',
                onPress: () => router.navigate('/invitaciones'),
              },
              {
                title: 'Armar un programa',
                icon: 'routines',
                variant: 'secondary',
                onPress: () => router.navigate('/programas'),
              },
            ]}
          />
        ) : undefined
      }
    />
  );
}
