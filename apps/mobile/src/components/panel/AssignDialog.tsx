import {
  ASSIGN_MAX_STUDENTS,
  type CoachFailure,
  type CoachStudent,
  type ProgramDoc,
  type RoutineDetail,
} from '@gym/core';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { namesLine } from '../../lib/coach/assignDraft';
import { useCoach } from '../../lib/coach/CoachProvider';
import { buildProgramDoc } from '../../lib/coach/programDoc';
import { filterStudents, weekStartIso } from '../../lib/coach/students';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { groupPrograms, type Overrides } from '../../lib/panel/assign';
import { notifyCountersChanged } from '../../lib/panel/countersBus';
import { OFFLINE_WRITE_TEXT, useOnline } from '../../lib/panel/online';
import { colors, inputType, radii, space, stroke } from '../../theme';
import { Avatar } from '../coach/Avatar';
import { Button } from '../Button';
import { Icon } from '../icons';
import { LoadingState } from '../LoadingState';
import { SelectCheck } from '../SelectCheck';
import { Text } from '../Text';

import { AssignTable } from './AssignTable';

type Step = 'routine' | 'students' | 'adjust';

const STEP_LABEL: Record<Step, string> = {
  routine: 'Programa',
  students: 'Alumnos',
  adjust: 'Ajuste',
};

/** Why a call failed, as the end of a sentence (same texts as the phone's review). */
function reasonText(reason: CoachFailure): string {
  switch (reason) {
    case 'offline':
      return 'Sin conexión: probá de nuevo cuando vuelva.';
    case 'unauthorized':
      return 'Tu sesión venció: entrá de nuevo y probá otra vez.';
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

/**
 * AssignDialog (design/S13, P6 on the computer): a 1040 window with the steps of the phone's assign flow:
 * the program (skipped when `routineId` is given), the students (check list with search) and the
 * adjustment per student, then «Asignar a N alumnos». Same call as the phone, `startWeek: 0` (there are
 * no weeks to show). `students` preselects (the ficha's «Cambiar programa»). The builder opens it with
 * its routine.
 */
export function AssignDialog({
  routineId,
  students: preselected = [],
  onClose,
}: {
  routineId?: string;
  students?: readonly string[];
  onClose: () => void;
}) {
  const repos = useRepositories();
  const { client } = useCoach();
  const online = useOnline();
  const [routine, setRoutine] = useState<string | undefined>(routineId);
  const [step, setStep] = useState<Step>(routineId ? 'students' : 'routine');
  const [selected, setSelected] = useState<readonly string[]>(preselected);
  const [query, setQuery] = useState('');
  const [overrides, setOverrides] = useState<Overrides>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string[] | null>(null);

  const weekStart = weekStartIso(new Date());
  const loaded = useCoachLoad(`students:${weekStart}`, () => client.students(weekStart));
  const everyone = useMemo(
    () =>
      [...(loaded.view?.data.students ?? [])].sort((a, b) =>
        a.displayName.localeCompare(b.displayName, 'es'),
      ),
    [loaded.view],
  );
  const shown = useMemo(() => filterStudents(everyone, query), [everyone, query]);
  const picked = useMemo(
    () => everyone.filter((s) => selected.includes(s.userId)),
    [everyone, selected],
  );

  const routines = useAsync(
    async () => (await repos.routines.list()).filter((r) => !r.readOnly),
    [repos],
  );
  const detail = useAsync<{
    routine: RoutineDetail;
    doc: ProgramDoc;
    names: Map<string, string>;
  } | null>(async () => {
    if (!routine) return null;
    const [r, doc] = await Promise.all([
      repos.routines.getById(routine),
      buildProgramDoc(repos, routine),
    ]);
    if (!r || !doc) return null;
    const ids = [...new Set(r.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))];
    const found = await repos.exercises.getByIds(ids);
    return { routine: r, doc, names: new Map(found.map((e) => [e.id, e.name] as const)) };
  }, [repos, routine]);
  const program = detail.data;

  const toggle = (id: string) => {
    const on = selected.includes(id);
    setSelected(on ? selected.filter((x) => x !== id) : [...selected, id]);
    // Leaving a student out forgets what was changed for them.
    if (on) setOverrides(({ [id]: _gone, ...rest }) => rest);
  };

  async function assign() {
    if (!program || !routine || busy || !online || picked.length === 0) return;
    setBusy(true);
    setFailure(null);
    let left = picked;
    let names: string[] = [];
    let stopped: CoachFailure | null = null;
    outer: for (const group of groupPrograms(picked, program.doc, overrides)) {
      for (let i = 0; i < group.students.length; i += ASSIGN_MAX_STUDENTS) {
        const part = group.students.slice(i, i + ASSIGN_MAX_STUDENTS);
        const res = await client.assign({
          studentIds: part.map((s) => s.userId),
          sourceRoutineId: routine,
          startWeek: 0,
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
    setBusy(false);
    if (names.length > 0) notifyCountersChanged();
    setSelected(left.map((s) => s.userId));
    if (stopped) {
      const head =
        names.length > 0
          ? `Se asignó a ${namesLine(names)}. Falta ${namesLine(left.map((s) => s.displayName))}: `
          : '';
      setFailure(`${head}${reasonText(stopped)}${names.length === 0 ? ' No se asignó nada.' : ''}`);
    } else setDone(names);
  }

  const canNext =
    step === 'routine' ? routine !== undefined : step === 'students' ? picked.length > 0 : false;
  const back =
    step === 'adjust' ? 'students' : step === 'students' && !routineId ? 'routine' : null;
  const steps: Step[] = routineId ? ['students', 'adjust'] : ['routine', 'students', 'adjust'];

  let body: React.ReactNode;
  if (done)
    body = (
      <View style={styles.center}>
        <Text variant="displayM">Asignado</Text>
        <Text variant="body" color="textBody" style={styles.centerText}>
          {`${program?.doc.name ?? 'El programa'} quedó asignado a ${namesLine(done)}. Les llega a su teléfono: lo empiezan cuando quieran.`}
        </Text>
        <Button title="Listo" fullWidth={false} onPress={onClose} />
      </View>
    );
  else if (step === 'routine')
    body = (
      <ScrollView style={styles.list} showsVerticalScrollIndicator>
        {routines.data === undefined ? (
          <LoadingState />
        ) : routines.data.length === 0 ? (
          <Text variant="body" color="textBody">
            Todavía no armaste programas. Armá uno en Programas y volvé a asignarlo.
          </Text>
        ) : (
          routines.data.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="radio"
              accessibilityLabel={r.name}
              accessibilityState={{ selected: routine === r.id }}
              onPress={() => setRoutine(r.id)}
              style={[styles.row, routine === r.id && styles.rowOn]}
            >
              <View style={styles.texts}>
                <Text variant="authRowTitle" numberOfLines={1}>
                  {r.name}
                </Text>
                <Text variant="caption" color="textSecondary">
                  {`${r.dayCount} ${r.dayCount === 1 ? 'día' : 'días'}`}
                </Text>
              </View>
              <SelectCheck selected={routine === r.id} />
            </Pressable>
          ))
        )}
      </ScrollView>
    );
  else if (step === 'students')
    body = (
      <>
        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Icon name="search" size={18} color="textTertiary" />
            <TextInput
              accessibilityLabel="Buscar alumno"
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar alumno"
              placeholderTextColor={colors.textDisabled}
              selectionColor={colors.accent}
              autoCorrect={false}
              style={styles.searchInput}
            />
          </View>
          <Text variant="panelEyebrow" color="textSecondary" accessibilityLiveRegion="polite">
            {`ALUMNOS · ${picked.length} ${picked.length === 1 ? 'ELEGIDO' : 'ELEGIDOS'}`}
          </Text>
        </View>
        {loaded.view === null ? (
          <LoadingState />
        ) : (
          <ScrollView style={styles.list} showsVerticalScrollIndicator>
            {shown.length === 0 ? (
              <Text variant="body" color="textBody">
                {everyone.length === 0
                  ? 'Todavía no tenés alumnos a quienes asignar.'
                  : 'Nadie se llama así entre tus alumnos.'}
              </Text>
            ) : (
              shown.map((s) => (
                <StudentRow
                  key={s.userId}
                  student={s}
                  on={selected.includes(s.userId)}
                  onPress={() => toggle(s.userId)}
                />
              ))
            )}
          </ScrollView>
        )}
      </>
    );
  else
    body = program ? (
      <ScrollView style={styles.list} showsVerticalScrollIndicator>
        <AssignTable
          days={program.routine.days}
          names={program.names}
          students={picked}
          overrides={overrides}
          onChange={setOverrides}
          disabled={busy || !online}
        />
      </ScrollView>
    ) : (
      <LoadingState />
    );

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.centerAll}>
        <Pressable
          accessibilityLabel="Cerrar"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, styles.scrim]}
        />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.titleRow}>
            <View style={styles.texts}>
              <Text variant="displayL" numberOfLines={1} accessibilityRole="header">
                {program ? `Asignar «${program.doc.name}»` : 'Asignar programa'}
              </Text>
              {done ? null : (
                <Text variant="caption" color="textSecondary">
                  {steps.map((s, i) => `${i + 1} ${STEP_LABEL[s]}`).join('  ·  ')}
                </Text>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              onPress={onClose}
              style={styles.close}
            >
              <Icon name="close" size={18} color="textPrimary" />
            </Pressable>
          </View>
          {body}
          {failure ? (
            <Text variant="authNote" color="danger" accessibilityLiveRegion="polite">
              {failure}
            </Text>
          ) : null}
          {done ? null : (
            <View style={styles.footer}>
              {online ? null : (
                <Text variant="authNote" color="record" style={styles.texts}>
                  {OFFLINE_WRITE_TEXT}
                </Text>
              )}
              <View style={styles.spacer} />
              <Button
                title={back ? 'Atrás' : 'Cancelar'}
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => (back ? setStep(back) : onClose())}
              />
              {step === 'adjust' ? (
                <Button
                  title={`Asignar a ${picked.length} ${picked.length === 1 ? 'alumno' : 'alumnos'}`}
                  size="sm"
                  fullWidth={false}
                  loading={busy}
                  disabled={!online || picked.length === 0 || !program}
                  onPress={() => void assign()}
                />
              ) : (
                <Button
                  title="Siguiente"
                  size="sm"
                  fullWidth={false}
                  disabled={!canNext}
                  onPress={() => setStep(step === 'routine' ? 'students' : 'adjust')}
                />
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function StudentRow({
  student,
  on,
  onPress,
}: {
  student: CoachStudent;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={student.displayName}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      // The browser only presses a checkbox with Enter; the Space bar toggles it too.
      onKeyDown={(e) => {
        if (e.nativeEvent.key === ' ') {
          e.preventDefault();
          onPress();
        }
      }}
      style={[styles.row, on && styles.rowOn]}
    >
      <Avatar name={student.displayName} size={36} />
      <View style={styles.texts}>
        <Text variant="authRowTitle" numberOfLines={1}>
          {student.displayName}
        </Text>
        <Text variant="caption" color="textSecondary" numberOfLines={1}>
          {student.programName ? `Hoy: ${student.programName}` : 'Sin programa'}
        </Text>
      </View>
      <SelectCheck selected={on} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  centerAll: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
  scrim: { backgroundColor: colors.scrim },
  card: {
    width: '100%',
    maxWidth: 1040,
    maxHeight: '92%',
    padding: 28,
    gap: space.lg,
    borderRadius: radii.sheet,
    backgroundColor: colors.surfaceRaised,
    borderWidth: stroke.hairline,
    borderColor: colors.borderRaised,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  texts: { flex: 1, minWidth: 0 },
  close: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { flexGrow: 0, minHeight: 120 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radii.lg - 2,
  },
  rowOn: { backgroundColor: colors.surface },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  search: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.background,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, ...inputType.emailInput, color: colors.textPrimary, padding: 0 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  spacer: { flex: 1 },
  center: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
  centerText: { textAlign: 'center', maxWidth: 520 },
});
