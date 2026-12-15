import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  ActionMenu,
  ErrorState,
  IconButton,
  LoadingState,
  ScreenContainer,
  SegmentedControl,
  Text,
} from '../../../components';
import { AuthNotice } from '../../../components/account/AuthNotice';
import { Avatar } from '../../../components/coach/Avatar';
import { SignalNotice } from '../../../components/coach/SignalNotice';
import { StudentProgress, StudentRecords } from '../../../components/coach/StudentProgress';
import { StudentRoutines } from '../../../components/coach/StudentRoutines';
import { StudentWorkouts, WORKOUTS_PAGE } from '../../../components/coach/StudentWorkouts';
import { useSettings } from '../../../data/useSettings';
import { useCoach } from '../../../lib/coach/CoachProvider';
import { confirmNative } from '../../../lib/coach/confirmNative';
import { joinNames, sinceLabel } from '../../../lib/coach/inviteFormat';
import {
  activeProgram,
  forgetStudent,
  programWeek,
  weekStartIso,
  weekStreak,
} from '../../../lib/coach/students';
import { useCoachLoad } from '../../../lib/coach/useCoachLoad';
import { formatNumber, kgToUnit } from '../../../lib/format';
import { useNow } from '../../../lib/useNow';
import { colors, radii, space } from '../../../theme';

type Tab = 'entrenos' | 'rutinas' | 'progreso' | 'records';

/** StudentProfile (design/S12 P5 «Ficha»): who they are, the program, three numbers and four tabs. */
export default function StudentProfileRoute() {
  const router = useRouter();
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const { client, cache } = useCoach();
  const [menuOpen, setMenuOpen] = useState(false);
  const [removeFailure, setRemoveFailure] = useState<string | null>(null);
  const { unit } = useSettings();
  const now = useNow(60_000);
  const [tab, setTab] = useState<Tab>('entrenos');
  const weekStart = weekStartIso(new Date(now));
  const students = useCoachLoad(`students:${weekStart}`, () => client.students(weekStart));
  const routines = useCoachLoad(`routines:${studentId}`, () => client.routines(studentId));
  const assignments = useCoachLoad(`assignments:${studentId}`, () =>
    client.listAssignments(studentId),
  );
  const workouts = useCoachLoad(`workouts:${studentId}`, () =>
    client.workouts(studentId, { limit: WORKOUTS_PAGE }),
  );
  const records = useCoachLoad(`records:${studentId}`, () => client.records(studentId));
  const exercises = useCoachLoad(`exercises:${studentId}`, () => client.exercises(studentId));

  const student = students.view?.data.students.find((s) => s.userId === studentId);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/alumnos'));
  async function removeStudent() {
    if (!student) return;
    const first = student.displayName.split(' ')[0] ?? student.displayName;
    const yes = await confirmNative({
      title: `¿Quitar a ${student.displayName}?`,
      message: `Deja de aparecer en tus alumnos y ya no vas a ver sus entrenos. Su programa le queda en el teléfono como rutina suya. Tus comentarios se borran.`,
      confirmLabel: 'Quitar',
    });
    if (!yes) return;
    setRemoveFailure(null);
    const result = await client.cutLink(student.linkId);
    if (!result.ok && result.reason !== 'not_found') {
      setRemoveFailure(
        result.reason === 'offline'
          ? `Sin señal: no pudimos quitar a ${first}. Probá cuando vuelva.`
          : `No pudimos quitar a ${first}. Probá de nuevo.`,
      );
      return;
    }
    forgetStudent(cache, studentId);
    back();
  }

  const topBar = (
    <View style={styles.topBar}>
      <IconButton round glyph="chevronLeft" label="Volver" onPress={back} />
      {student ? (
        <IconButton round glyph="⋯" label="Más opciones" onPress={() => setMenuOpen(true)} />
      ) : null}
    </View>
  );

  if (!student) {
    return (
      <ScreenContainer>
        {topBar}
        {students.loading ? (
          <LoadingState />
        ) : students.view ? (
          <AuthNotice
            text="Este alumno ya no está en tu lista."
            actionLabel="Volver"
            onAction={back}
          />
        ) : students.failure === 'offline' ? (
          <AuthNotice
            text="Sin señal. La ficha se baja de internet; probá cuando vuelva."
            actionLabel="Reintentar"
            onAction={students.reload}
          />
        ) : (
          <ErrorState message="No pudimos cargar al alumno." onRetry={students.reload} />
        )}
      </ScreenContainer>
    );
  }

  const program = routines.view ? activeProgram(routines.view.data.routines) : null;
  const assignment = program?.routine.assignmentId
    ? assignments.view?.data.assignments.find((a) => a.id === program.routine.assignmentId)
    : undefined;
  // V3 routines are one week that repeats: «Semana N de M» only for a program with several weeks.
  const week =
    program && assignment && program.weekCount > 1
      ? programWeek(assignment.startWeek, assignment.createdAt, program.weekCount, now)
      : null;
  const others = Array.from(
    new Set(
      (routines.view?.data.routines ?? [])
        .filter((r) => r.origin === 'otherCoach' && r.authorName)
        .map((r) => r.authorName as string),
    ),
  );
  const first = student.displayName.split(' ')[0] ?? student.displayName;
  const sub = [
    `Alumno ${sinceLabel(student.linkedAt, new Date(now)).toLowerCase()}`,
    others.length ? `también entrena con ${joinNames(others)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const target = program?.target ?? 0;
  const streak = workouts.view
    ? weekStreak(
        workouts.view.data.workouts.map((w) => w.digest.startedAt),
        now,
      )
    : null;
  const top = records.view?.data.records.reduce<{ id: string; kg: number } | null>(
    (best, r) =>
      r.maxWeightKg && (!best || r.maxWeightKg.value > best.kg)
        ? { id: r.exerciseId, kg: r.maxWeightKg.value }
        : best,
    null,
  );
  const topName = top
    ? exercises.view?.data.exercises.find((e) => e.exerciseId === top.id)?.name
    : undefined;
  const stale = students.view?.stale ?? false;

  return (
    <ScreenContainer>
      {topBar}
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <Avatar name={student.displayName} size={52} />
          <View style={styles.headTexts}>
            <Text variant="studentName" numberOfLines={2} accessibilityRole="header">
              {student.displayName}
            </Text>
            <Text variant="caption" numberOfLines={2}>
              {sub}
            </Text>
          </View>
        </View>
        {stale && students.view ? (
          <SignalNotice nowMs={now} fetchedAt={students.view.fetchedAt} onRetry={students.reload} />
        ) : null}
        {removeFailure ? (
          <AuthNotice
            text={removeFailure}
            actionLabel="Reintentar"
            onAction={() => void removeStudent()}
          />
        ) : null}

        <View style={styles.program}>
          <Text variant="label">PROGRAMA</Text>
          {program ? (
            <>
              <Text variant="displayM" numberOfLines={2}>
                {program.name}
              </Text>
              {week ? (
                <Text variant="caption" numberOfLines={1}>
                  {`Semana ${week} de ${program.weekCount}`}
                </Text>
              ) : null}
            </>
          ) : (
            <Text variant="bodyM" color="textBody">
              {`${first} todavía no tiene un programa tuyo.`}
            </Text>
          )}
        </View>

        <View style={styles.stats}>
          <Stat
            label="SEMANA"
            value={target > 0 ? `${student.workoutsSince}/${target}` : `${student.workoutsSince}`}
          />
          <View style={styles.statDivider} />
          <Stat
            label={topName ? topName.toUpperCase() : 'MEJOR PESO'}
            value={top ? formatNumber(kgToUnit(top.kg, unit)) : '—'}
          />
          <View style={styles.statDivider} />
          <Stat label="RACHA" value={streak === null ? '—' : `${streak} sem`} />
        </View>

        <SegmentedControl
          variant="mode"
          accessibilityLabel="Secciones de la ficha"
          options={[
            { value: 'entrenos', label: 'Entrenos' },
            { value: 'rutinas', label: 'Rutinas' },
            { value: 'progreso', label: 'Progreso' },
            { value: 'records', label: 'Récords' },
          ]}
          value={tab}
          onChange={setTab}
        />

        <View style={styles.tabBody}>
          {tab === 'entrenos' ? (
            <StudentWorkouts
              studentId={studentId}
              first={workouts}
              nowMs={now}
              onOpen={(id) => router.push(`/alumno/${studentId}/entreno/${id}`)}
            />
          ) : tab === 'rutinas' ? (
            <StudentRoutines studentId={studentId} studentName={student.displayName} nowMs={now} />
          ) : tab === 'progreso' ? (
            <StudentProgress studentId={studentId} nowMs={now} />
          ) : (
            <StudentRecords studentId={studentId} nowMs={now} />
          )}
        </View>
      </ScrollView>
      <ActionMenu
        visible={menuOpen}
        items={[
          {
            label: 'Quitar alumno',
            icon: 'trash',
            destructive: true,
            onPress: () => {
              setMenuOpen(false);
              void removeStudent();
            },
          },
        ]}
        onClose={() => setMenuOpen(false)}
      />
    </ScreenContainer>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="label" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="numL" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: space.sm,
    paddingBottom: space.sm,
  },
  content: { gap: space.md, paddingBottom: space.xxl },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  headTexts: { flex: 1, gap: 2 },
  program: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: space.lg - 2,
    gap: 4,
  },
  stats: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingVertical: 14,
  },
  stat: { flex: 1, paddingHorizontal: 14, gap: 4 },
  statDivider: { width: 1, backgroundColor: colors.divider },
  tabBody: { marginTop: space.xs },
});
