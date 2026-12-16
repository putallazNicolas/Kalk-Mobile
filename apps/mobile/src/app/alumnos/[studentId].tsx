import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AuthNotice } from '../../components/account/AuthNotice';
import { SignalNotice } from '../../components/coach/SignalNotice';
import { StudentProgress, StudentRecords } from '../../components/coach/StudentProgress';
import { StudentRoutines } from '../../components/coach/StudentRoutines';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { AssignDialog } from '../../components/panel/AssignDialog';
import { ProfileHeader } from '../../components/panel/ProfileHeader';
import { ProfileSide } from '../../components/panel/ProfileSide';
import { ProfileStrip } from '../../components/panel/ProfileStrip';
import { ProfileWorkout } from '../../components/panel/ProfileWorkout';
import { ProfileWorkoutList } from '../../components/panel/ProfileWorkoutList';
import { SegmentedControl } from '../../components/SegmentedControl';
import { useSettings } from '../../data/useSettings';
import { useCoach } from '../../lib/coach/CoachProvider';
import { confirmNative } from '../../lib/coach/confirmNative';
import { joinNames, sinceLabel } from '../../lib/coach/inviteFormat';
import {
  activeProgram,
  forgetStudent,
  programWeek,
  weekStartIso,
  weekStreak,
} from '../../lib/coach/students';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { formatNumber, kgToUnit } from '../../lib/format';
import { usePanelMode } from '../../lib/panel/mode';
import { neighbourWorkout, profileColumns, programLine, topRecord } from '../../lib/panel/profile';
import { useArrowKeys } from '../../lib/panel/useWindowKeys';
import { PANEL_WORKOUTS_PAGE, useWorkoutPages } from '../../lib/panel/useWorkoutPages';
import { useNow } from '../../lib/useNow';
import { colors, space } from '../../theme';

type Tab = 'entrenos' | 'rutinas' | 'progreso' | 'records';

/** Panel · ficha del alumno (design/W3, P5 in columns). Read-only: only comments are written. */
export default function StudentProfilePanelRoute() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const mode = usePanelMode();
  if (mode !== 'panel') {
    return <Redirect href={{ pathname: '/alumno/[studentId]', params: { studentId } }} />;
  }
  return <StudentProfile studentId={studentId} />;
}

function StudentProfile({ studentId }: { studentId: string }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const columns = profileColumns(width);
  const { client, cache } = useCoach();
  const { unit } = useSettings();
  const now = useNow(60_000);
  const [tab, setTab] = useState<Tab>('entrenos');
  const [picked, setPicked] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [removeFailure, setRemoveFailure] = useState<string | null>(null);

  const weekStart = weekStartIso(new Date(now));
  const students = useCoachLoad(`students:${weekStart}`, () => client.students(weekStart));
  const profile = useCoachLoad('profile', () => client.getProfile());
  const routines = useCoachLoad(`routines:${studentId}`, () => client.routines(studentId));
  const assignments = useCoachLoad(`assignments:${studentId}`, () =>
    client.listAssignments(studentId),
  );
  const workouts = useCoachLoad(`workouts:${studentId}`, () =>
    client.workouts(studentId, { limit: PANEL_WORKOUTS_PAGE }),
  );
  const records = useCoachLoad(`records:${studentId}`, () => client.records(studentId));
  const exercises = useCoachLoad(`exercises:${studentId}`, () => client.exercises(studentId));
  const pages = useWorkoutPages(studentId, workouts);

  const ids = pages.items.map((w) => w.digest.workoutId);
  const selectedId = picked && ids.includes(picked) ? picked : (ids[0] ?? null);
  useArrowKeys((key) => setPicked(neighbourWorkout(ids, selectedId, key)));

  const student = students.view?.data.students.find((s) => s.userId === studentId);
  const back = () => router.navigate('/alumnos');

  async function removeStudent() {
    if (!student) return;
    const first = student.displayName.split(' ')[0] ?? student.displayName;
    const yes = await confirmNative({
      title: `¿Quitar a ${student.displayName}?`,
      message:
        'Deja de aparecer en tus alumnos y ya no vas a ver sus entrenos. Su programa le queda en el teléfono como rutina suya. Tus comentarios se borran.',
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

  if (!student) {
    return (
      <View style={styles.root}>
        {students.loading ? (
          <LoadingState />
        ) : students.view ? (
          <AuthNotice
            text="Este alumno ya no está en tu lista."
            actionLabel="Volver a Alumnos"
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
      </View>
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
  const line = program
    ? `${programLine(program.target, assignment?.createdAt)}${week ? ` · Semana ${week} de ${program.weekCount}` : ''}`
    : '';
  const others = Array.from(
    new Set(
      (routines.view?.data.routines ?? [])
        .filter((r) => r.origin === 'otherCoach' && r.authorName)
        .map((r) => r.authorName as string),
    ),
  );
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
  const top = records.view ? topRecord(records.view.data.records) : null;
  const topName = top
    ? exercises.view?.data.exercises.find((e) => e.exerciseId === top.exerciseId)?.name
    : undefined;
  const numbers = [
    {
      label: 'ESTA SEMANA',
      value: target > 0 ? `${student.workoutsSince}/${target}` : `${student.workoutsSince}`,
    },
    {
      label: topName ? topName.toUpperCase() : 'MEJOR PESO',
      value: top ? formatNumber(kgToUnit(top.kg, unit)) : '—',
    },
    { label: 'RACHA', value: streak === null ? '—' : `${streak} sem` },
  ];
  const stale = students.view?.stale ?? false;
  const selected = pages.items.find((w) => w.digest.workoutId === selectedId);
  const seriesText = selected
    ? `${selected.digest.completedSets} ${selected.digest.completedSets === 1 ? 'serie' : 'series'} · ${Math.max(1, Math.round(selected.digest.durationSeconds / 60))} min`
    : '';

  const list = (
    <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
      <ProfileWorkoutList
        items={pages.items}
        selectedId={selectedId}
        onSelect={setPicked}
        nowMs={now}
        hasMore={pages.hasMore}
        busy={pages.busy}
        moreFailure={pages.moreFailure}
        onMore={() => void pages.loadMore()}
      />
    </ScrollView>
  );
  const detail = selectedId ? (
    <ProfileWorkout
      key={selectedId}
      studentId={studentId}
      workoutId={selectedId}
      studentName={student.displayName}
      seriesText={seriesText}
      nowMs={now}
      coachName={profile.view?.data.displayName ?? ''}
    />
  ) : (
    <View style={styles.emptyDetail} />
  );

  return (
    <View style={styles.root}>
      <ProfileHeader
        name={student.displayName}
        sub={sub}
        onBack={back}
        onChangeProgram={() => setAssigning(true)}
        onRemove={() => void removeStudent()}
      />
      {assigning ? (
        <AssignDialog students={[studentId]} onClose={() => setAssigning(false)} />
      ) : null}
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
      <ProfileStrip program={program ? { name: program.name, line } : null} numbers={numbers} />
      {columns === 'three' ? (
        <View style={styles.three}>
          <View style={styles.colLeft}>{list}</View>
          <View style={styles.colCenter}>{detail}</View>
          <View style={styles.colRight}>
            <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
              <ProfileSide
                studentId={studentId}
                studentName={student.displayName}
                nowMs={now}
                {...(topName ? { topName } : {})}
              />
            </ScrollView>
          </View>
        </View>
      ) : (
        <>
          <View style={styles.tabs}>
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
          </View>
          {tab === 'entrenos' ? (
            <View style={styles.two}>
              <View style={styles.colLeftTablet}>{list}</View>
              <View style={styles.colCenter}>{detail}</View>
            </View>
          ) : (
            <ScrollView style={styles.single} showsVerticalScrollIndicator={false}>
              {tab === 'rutinas' ? (
                <StudentRoutines
                  studentId={studentId}
                  studentName={student.displayName}
                  nowMs={now}
                />
              ) : tab === 'progreso' ? (
                <StudentProgress studentId={studentId} nowMs={now} />
              ) : (
                <StudentRecords studentId={studentId} nowMs={now} />
              )}
            </ScrollView>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    paddingTop: 28,
    paddingHorizontal: 32,
    paddingBottom: 24,
    gap: space.lg,
    backgroundColor: colors.background,
  },
  three: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 12 },
  two: { flex: 1, minHeight: 0, flexDirection: 'row', gap: space.lg },
  colLeft: { width: 320, minHeight: 0 },
  colLeftTablet: { width: 280, minHeight: 0 },
  colCenter: { flex: 1, minWidth: 0, minHeight: 0 },
  colRight: { width: 300, minHeight: 0 },
  list: { flex: 1, minHeight: 0 },
  tabs: { width: 362 },
  single: { flex: 1, minHeight: 0, maxWidth: 640 },
  emptyDetail: { flex: 1 },
});
