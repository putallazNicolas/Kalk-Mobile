import type { CoachFailure, ProgramDoc } from '@gym/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  Chip,
  EmptyState,
  LoadingState,
  Notice,
  SheetHeader,
  Text,
} from '../../components';
import { Avatar } from '../../components/coach/Avatar';
import { useRepositories } from '../../data/DataProvider';
import { assignDraft, namesLine } from '../../lib/coach/assignDraft';
import { useCoachClient } from '../../lib/coach/CoachClientProvider';
import { buildProgramDoc } from '../../lib/coach/programDoc';
import { colors, space, stroke } from '../../theme';

/** What each failure tells the coach. Nothing is assigned on any of them. */
function failureText(reason: CoachFailure): string {
  switch (reason) {
    case 'offline':
      return 'Sin señal. No se asignó nada: probá de nuevo cuando tengas conexión.';
    case 'unauthorized':
      return 'Tu sesión venció. Entrá de nuevo desde Perfil y probá otra vez.';
    case 'not_found':
      return 'Alguno de los alumnos ya no está vinculado con vos. No se asignó nada: volvé a elegir.';
    case 'invalid':
      return 'El programa no es válido (revisá que tenga días y ejercicios). No se asignó nada.';
    case 'rate_limited':
      return 'Demasiados pedidos. Esperá un momento y probá de nuevo.';
    default:
      return 'No pudimos asignar el programa. No se asignó nada: probá de nuevo.';
  }
}

/**
 * AssignReview (design/S12, P6 "Ajustar y elegir semana"): what is about to happen, one line per
 * student, the start week and «Asignar a N alumnos». Offline says so and assigns nothing.
 *
 * «Ajustar» per student (the Armar día editor on a per-student copy) is not in this PR: every
 * student gets the program as it is (docs/DECISIONS.md).
 */
export default function AssignReview() {
  const { routineId } = useLocalSearchParams<{ routineId: string }>();
  const repos = useRepositories();
  const client = useCoachClient();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const students = assignDraft.get();
  const [program, setProgram] = useState<ProgramDoc | null | undefined>(undefined);
  const [week, setWeek] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<CoachFailure | null>(null);
  const [done, setDone] = useState<string[] | null>(null);

  useEffect(() => {
    let alive = true;
    void buildProgramDoc(repos, routineId).then((doc) => {
      if (alive) setProgram(doc);
    });
    return () => {
      alive = false;
    };
  }, [repos, routineId]);

  async function assign() {
    if (!program || busy) return;
    setBusy(true);
    setFailure(null);
    const res = await client.assign({
      studentIds: students.map((s) => s.userId),
      sourceRoutineId: routineId,
      startWeek: week,
      program,
    });
    setBusy(false);
    if (res.ok) {
      setDone(students.map((s) => s.displayName));
      assignDraft.clear();
    } else setFailure(res.reason);
  }

  function close() {
    router.dismissTo('/(tabs)/rutinas');
  }

  const weeks = program?.weeks.length ?? 0;
  let body: React.ReactNode;
  if (done)
    body = (
      <View style={styles.center}>
        <Text variant="displayM">Asignado</Text>
        <Text variant="body" style={styles.centerText}>
          {`${program?.name ?? 'El programa'} quedó asignado a ${namesLine(done)}. Les llega a su teléfono inactivo: lo empiezan cuando quieran.`}
        </Text>
        <Button title="Listo" onPress={close} />
      </View>
    );
  else if (program === undefined) body = <LoadingState />;
  else if (program === null || students.length === 0)
    body = (
      <EmptyState
        title={program === null ? 'Rutina no encontrada' : 'No elegiste alumnos'}
        message="Volvé y elegí a quién asignársela."
      />
    );
  else
    body = (
      <>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text variant="label">Para cada uno</Text>
          <View>
            {students.map((s) => (
              <View key={s.userId} style={styles.row}>
                <Avatar name={s.displayName} />
                <View style={styles.texts}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {s.displayName}
                  </Text>
                  <Text variant="caption" numberOfLines={2}>
                    {s.hasThisProgram
                      ? 'Ya tenía este programa: se le manda de nuevo, igual al programa'
                      : 'Igual al programa'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
          {weeks > 1 ? (
            <View style={styles.weeks}>
              <Text variant="label">Empieza en la semana</Text>
              <View style={styles.chips}>
                {program.weeks.map((w, i) => (
                  <Chip
                    key={w.id}
                    label={`S${i + 1}`}
                    selected={week === i}
                    onPress={() => setWeek(i)}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {failure ? <Notice icon="warning" message={failureText(failure)} /> : null}
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          <Button
            title={`Asignar a ${students.length} ${students.length === 1 ? 'alumno' : 'alumnos'}`}
            loading={busy}
            onPress={() => void assign()}
          />
        </View>
      </>
    );

  return (
    <View style={styles.sheet}>
      <SheetHeader
        eyebrow="Asignar"
        title={program?.name ?? ''}
        subtitle={program && weeks > 1 ? `${weeks} semanas` : undefined}
        onDone={done ? close : undefined}
        bordered
      />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surfaceRaised },
  content: { gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.lg },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderBottomWidth: stroke.hairline,
    borderBottomColor: colors.border,
  },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  weeks: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.border,
  },
  center: { flex: 1, justifyContent: 'center', gap: space.lg, padding: space.xl },
  centerText: { textAlign: 'center' },
});
