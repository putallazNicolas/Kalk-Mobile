import { ASSIGN_MAX_STUDENTS, type CoachFailure, type ProgramDoc } from '@gym/core';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, EmptyState, LoadingState, Notice, ScreenContainer, Text } from '../../components';
import { Avatar } from '../../components/coach/Avatar';
import { useRealRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { describeAdjustments, listAdjustments } from '../../lib/coach/adjust';
import { adjustStore, useAdjustVersion } from '../../lib/coach/adjustStore';
import { assignDraft, namesLine, type AssignStudent } from '../../lib/coach/assignDraft';
import { useCoachClient } from '../../lib/coach/CoachClientProvider';
import { buildProgramDoc } from '../../lib/coach/programDoc';
import { colors, hit, radii, space, stroke } from '../../theme';

/** Why a call failed, as the end of a sentence. */
function reasonText(reason: CoachFailure): string {
  switch (reason) {
    case 'offline':
      return 'Sin señal: probá de nuevo cuando tengas conexión.';
    case 'unauthorized':
      return 'Tu sesión venció: entrá de nuevo desde Perfil y probá otra vez.';
    case 'not_found':
      return 'Alguno de los alumnos ya no está vinculado con vos: volvé a elegir.';
    case 'invalid':
      return 'El programa no es válido (revisá que tenga días y ejercicios).';
    case 'rate_limited':
      return 'Demasiados pedidos: esperá un momento y probá de nuevo.';
    default:
      return 'No pudimos asignar el programa: probá de nuevo.';
  }
}

interface Summary {
  count: number;
  text: string;
}
const EQUAL: Summary = { count: 0, text: 'Igual al programa' };

/**
 * AssignReview (design/P6 board 3 «Ajustar y elegir semana»): a pushed screen with one row per
 * student («Igual al programa» or what the coach adjusted, in orange, with its «Ajustar» button),
 * the start week and «Asignar a N alumnos». Offline says so and assigns nothing.
 *
 * «Ajustar» opens the Armar día editor on a private copy of the program for that student
 * (`adjustStore`); each student then gets their own ProgramDoc: one POST per distinct program.
 */
export default function AssignReview() {
  const { routineId } = useLocalSearchParams<{ routineId: string }>();
  const repos = useRealRepositories();
  const client = useCoachClient();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [remaining, setRemaining] = useState<AssignStudent[]>(() => assignDraft.get());
  const [week, setWeek] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ reason: CoachFailure; pending: string[] } | null>(null);
  const [assigned, setAssigned] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const adjustVersion = useAdjustVersion();

  const loaded = useAsync<ProgramDoc | null>(
    () => buildProgramDoc(repos, routineId),
    [repos, routineId],
  );
  const program = loaded.data;

  // What each student's copy changes, against the coach's program.
  const summaries = useAsync<Record<string, Summary>>(async () => {
    if (!program) return {};
    const unit = (await repos.settings.get()).unit;
    const out: Record<string, Summary> = {};
    for (const s of remaining) {
      const copy = adjustStore.sandboxOf(s.userId);
      const doc = copy ? await buildProgramDoc(copy, routineId) : null;
      if (!copy || !doc) {
        out[s.userId] = EQUAL;
        continue;
      }
      const adjustments = listAdjustments(program, doc);
      const ids = adjustments.flatMap((a) =>
        'planned' in a && 'base' in a
          ? [a.planned.exerciseId, a.base.exerciseId]
          : 'planned' in a
            ? [a.planned.exerciseId]
            : 'base' in a
              ? [a.base.exerciseId]
              : [],
      );
      const names = new Map(
        (await copy.exercises.getByIds([...new Set(ids)])).map((e) => [e.id, e.name] as const),
      );
      out[s.userId] = describeAdjustments(adjustments, (id) => names.get(id) ?? 'Ejercicio', unit);
    }
    return out;
  }, [repos, routineId, program, remaining, adjustVersion]);

  // The copies belong to this review: leaving it forgets them.
  useEffect(
    () => () => {
      adjustStore.clear();
    },
    [],
  );

  async function adjust(student: AssignStudent) {
    const firstDay = program?.weeks[0]?.days[0];
    if (!program || !firstDay) return;
    await adjustStore.begin(repos, {
      userId: student.userId,
      displayName: student.displayName,
      routineId,
      base: program,
    });
    router.push({ pathname: '/rutina/dia/[dayId]', params: { dayId: firstDay.id } });
  }

  async function assign() {
    if (!program || busy || remaining.length === 0) return;
    setBusy(true);
    setFailure(null);
    // One program per distinct content: the students without adjustments share one call.
    const groups = new Map<string, { students: AssignStudent[]; doc: ProgramDoc }>();
    for (const s of remaining) {
      const copy = adjustStore.sandboxOf(s.userId);
      const doc = (copy ? await buildProgramDoc(copy, routineId) : null) ?? program;
      const key = JSON.stringify(doc);
      const group = groups.get(key) ?? { students: [], doc };
      group.students.push(s);
      groups.set(key, group);
    }
    let left = remaining;
    let names = assigned;
    let stopped: CoachFailure | null = null;
    outer: for (const group of groups.values()) {
      for (let i = 0; i < group.students.length; i += ASSIGN_MAX_STUDENTS) {
        const part = group.students.slice(i, i + ASSIGN_MAX_STUDENTS);
        const res = await client.assign({
          studentIds: part.map((s) => s.userId),
          sourceRoutineId: routineId,
          startWeek: week,
          program: group.doc,
        });
        if (!res.ok) {
          stopped = res.reason;
          break outer;
        }
        const ids = new Set(part.map((s) => s.userId));
        left = left.filter((s) => !ids.has(s.userId));
        names = [...names, ...part.map((s) => s.displayName)];
      }
    }
    setRemaining(left);
    setAssigned(names);
    setBusy(false);
    if (stopped) setFailure({ reason: stopped, pending: left.map((s) => s.displayName) });
    else {
      setDone(true);
      assignDraft.clear();
      adjustStore.clear();
    }
  }

  function close() {
    router.dismissTo('/(tabs)/rutinas');
  }

  const weeks = program?.weeks.length ?? 0;
  const reassigned = remaining.filter((s) => s.hasThisProgram).map((s) => s.displayName);
  const failureMessage = failure
    ? assigned.length === 0
      ? `${reasonText(failure.reason)} No se asignó nada.`
      : `Se asignó a ${namesLine(assigned)}. Falta ${namesLine(failure.pending)}: ${reasonText(failure.reason)}`
    : '';

  let body: React.ReactNode;
  if (done)
    body = (
      <View style={styles.center}>
        <Text variant="displayM">Asignado</Text>
        <Text variant="body" style={styles.centerText}>
          {`${program?.name ?? 'El programa'} quedó asignado a ${namesLine(assigned)}. Les llega a su teléfono inactivo: lo empiezan cuando quieran.`}
        </Text>
        <Button title="Listo" onPress={close} />
      </View>
    );
  else if (program === undefined) body = <LoadingState />;
  else if (program === null || remaining.length === 0)
    body = (
      <EmptyState
        title={program === null ? 'Rutina no encontrada' : 'No elegiste alumnos'}
        message="Volvé y elegí a quién asignársela."
      />
    );
  else {
    const days = program.weeks[0]?.days.length ?? 0;
    body = (
      <>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.head}>
            <Text variant="displayL" numberOfLines={2}>
              Asignar
            </Text>
            <Text variant="body" color="textBody" numberOfLines={2}>
              {weeks > 1
                ? `${program.name} · ${weeks} semanas`
                : `${program.name} · ${days} ${days === 1 ? 'día' : 'días'}`}
            </Text>
          </View>
          <Text variant="label" color="textSecondary" style={styles.sectionLabel}>
            Para cada uno
          </Text>
          <View style={styles.group}>
            {remaining.map((s, i) => {
              const summary = summaries.data?.[s.userId] ?? EQUAL;
              return (
                <View key={s.userId} style={[styles.row, i > 0 && styles.rowDivider]}>
                  <Avatar name={s.displayName} size={36} />
                  <View style={styles.texts}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {s.displayName}
                    </Text>
                    <Text
                      variant="caption"
                      color={summary.count > 0 ? 'accent' : 'textSecondary'}
                      numberOfLines={2}
                    >
                      {summary.text}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Ajustar para ${s.displayName}`}
                    disabled={busy}
                    onPress={() => void adjust(s)}
                    style={({ pressed }) => [styles.adjust, pressed && styles.pressed]}
                  >
                    <Text variant="buttonS">Ajustar</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
          {weeks > 1 ? (
            <>
              <Text variant="label" color="textSecondary" style={styles.sectionLabel}>
                Empieza en la semana
              </Text>
              <View style={styles.chips}>
                {program.weeks.map((w, i) => (
                  <Pressable
                    key={w.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Semana ${i + 1}`}
                    accessibilityState={{ selected: week === i }}
                    onPress={() => setWeek(i)}
                    style={[styles.chip, week === i && styles.chipOn]}
                  >
                    <Text variant="numS" color={week === i ? 'onAccent' : 'textBody'}>
                      {`S${i + 1}`}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          {reassigned.length > 0 ? (
            <Text variant="caption" color="textTertiary">
              {weeks > 1
                ? `${namesLine(reassigned)} ya ${reassigned.length === 1 ? 'tenía' : 'tenían'} este programa: se ${reassigned.length === 1 ? 'le manda' : 'les manda'} de nuevo empezando en la semana que elijas.`
                : `${namesLine(reassigned)} ya ${reassigned.length === 1 ? 'tenía' : 'tenían'} este programa: se ${reassigned.length === 1 ? 'le manda' : 'les manda'} de nuevo.`}
            </Text>
          ) : null}
          {failure ? <Notice icon="warning" message={failureMessage} /> : null}
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          <Button
            title={`Asignar a ${remaining.length} ${remaining.length === 1 ? 'alumno' : 'alumnos'}`}
            loading={busy}
            onPress={() => void assign()}
          />
        </View>
      </>
    );
  }

  return (
    <ScreenContainer edges={['left', 'right']} padded={false}>
      <Stack.Screen options={{ headerBackVisible: !done, gestureEnabled: !done }} />
      {body}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xl,
  },
  head: { gap: space.md },
  sectionLabel: { marginTop: space.xs + 2 },
  group: { borderRadius: radii.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.md,
  },
  rowDivider: { borderTopWidth: stroke.hairline, borderTopColor: colors.divider },
  texts: { flex: 1, minWidth: 0, gap: 3 },
  adjust: {
    height: 36,
    minWidth: hit.min,
    paddingHorizontal: space.md,
    borderRadius: radii.md,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexGrow: 1,
    minWidth: 48,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.textPrimary },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  center: { flex: 1, justifyContent: 'center', gap: space.lg, padding: space.xl },
  centerText: { textAlign: 'center' },
});
