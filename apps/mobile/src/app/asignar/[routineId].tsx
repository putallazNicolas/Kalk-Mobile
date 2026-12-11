import type { CoachFailure } from '@gym/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  SelectCheck,
  Text,
} from '../../components';
import { Avatar } from '../../components/coach/Avatar';
import { useRealRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { assignDraft, type AssignStudent } from '../../lib/coach/assignDraft';
import { useCoachClient } from '../../lib/coach/CoachClientProvider';
import { colors, hit, inputType, radii, space, stroke } from '../../theme';

/** How many `GET /coach/students/:id/assignments` run at once. */
const BATCH = 6;

type Loaded =
  | { status: 'loading' }
  | { status: 'failed'; reason: CoachFailure }
  | { status: 'ready'; students: AssignStudent[]; routineName: string };

const LOADING: Loaded = { status: 'loading' };

/** The search matches name or email, ignoring case and accents. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es');
}

/**
 * AssignSheet (design/S12, P6 "Elegir alumnos"): the coach's active students with a search, bone
 * checkboxes and, under each name, the program they have from this coach. Needs signal: the list
 * comes from the API.
 */
export default function AssignSheet() {
  const { routineId } = useLocalSearchParams<{ routineId: string }>();
  const repos = useRealRepositories();
  const client = useCoachClient();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  const loaded = useAsync<Loaded>(async () => {
    const [routine, links] = await Promise.all([
      repos.routines.getById(routineId),
      client.listLinks(),
    ]);
    if (!links.ok) return { status: 'failed', reason: links.reason };
    const people = links.value.asCoach.map((l) => l.other);
    const students: AssignStudent[] = [];
    for (let i = 0; i < people.length; i += BATCH) {
      const chunk = people.slice(i, i + BATCH);
      const results = await Promise.all(
        chunk.map((p) =>
          Promise.all([client.routines(p.userId), client.listAssignments(p.userId)] as const),
        ),
      );
      for (const [k, person] of chunk.entries()) {
        const [routines, assignments] = results[k] ?? [];
        // Not knowing a student's program is no reason to hide them: they still can be picked.
        const current = routines?.ok
          ? routines.value.routines.find((r) => r.isActive && !r.archived)
          : undefined;
        const list = assignments?.ok ? assignments.value.assignments : [];
        students.push({
          userId: person.userId,
          displayName: person.displayName,
          email: person.email,
          ...(current ? { programName: current.program.name } : {}),
          hasThisProgram: list.some((a) => a.sourceRoutineId === routineId),
        });
      }
    }
    students.sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'));
    return { status: 'ready', students, routineName: routine?.name ?? '' };
  }, [repos, client, routineId]);
  const state: Loaded = loaded.data ?? LOADING;
  const load = loaded.reload;
  const students = useMemo(() => (state.status === 'ready' ? state.students : []), [state]);
  const shown = useMemo(() => {
    const q = normalize(query.trim());
    return q === ''
      ? students
      : students.filter((s) => normalize(`${s.displayName} ${s.email}`).includes(q));
  }, [students, query]);

  function toggle(id: string) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  function next() {
    assignDraft.set(students.filter((s) => selected.includes(s.userId)));
    router.push({ pathname: '/asignar/revisar', params: { routineId } });
  }

  let body: React.ReactNode;
  if (state.status === 'loading') body = <LoadingState />;
  else if (state.status === 'failed')
    body = (
      <ErrorState
        message={
          state.reason === 'offline'
            ? 'Sin señal. Para asignar necesitás conexión: la lista de alumnos viene de internet.'
            : state.reason === 'unauthorized'
              ? 'Tu sesión venció. Entrá de nuevo desde Perfil.'
              : 'No pudimos cargar a tus alumnos.'
        }
        onRetry={load}
      />
    );
  else if (students.length === 0)
    body = (
      <EmptyState
        icon="profile"
        title="Todavía no tenés alumnos"
        message="Invitá a alguien desde la pestaña Alumnos y volvé a asignar."
      />
    );
  else
    body = (
      <>
        <View style={styles.searchBox}>
          <Icon name="search" size={18} color="textTertiary" />
          <TextInput
            accessibilityLabel="Buscar alumno"
            value={query}
            onChangeText={setQuery}
            placeholder="Buscar alumno"
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.accent}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            style={styles.searchInput}
          />
        </View>
        <ScrollView
          style={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {shown.length === 0 ? (
            <Text variant="bodyS" color="textSecondary" style={styles.none}>
              Ningún alumno coincide con «{query.trim()}».
            </Text>
          ) : (
            <View style={styles.group}>
              {shown.map((s, i) => {
                const on = selected.includes(s.userId);
                return (
                  <Pressable
                    key={s.userId}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${s.displayName}, ${s.programName ? `programa ${s.programName}` : 'sin programa'}`}
                    onPress={() => toggle(s.userId)}
                    style={({ pressed }) => [
                      styles.row,
                      i > 0 && styles.rowDivider,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <SelectCheck selected={on} tone="bone" />
                    <Avatar name={s.displayName} size={34} />
                    <View style={styles.texts}>
                      <Text variant="bodyStrong" numberOfLines={1}>
                        {s.displayName}
                      </Text>
                      <Text variant="caption" numberOfLines={1}>
                        {`Hoy: ${s.programName ?? 'Sin programa'}`}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>
        <Button
          title={
            selected.length === 0
              ? 'Elegí alumnos'
              : `Seguir · ${selected.length} ${selected.length === 1 ? 'alumno' : 'alumnos'}`
          }
          disabled={selected.length === 0}
          onPress={next}
        />
      </>
    );

  // The sheet of design/P6 board 2: the routine dimmed behind, 120 pt from the top.
  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar"
        onPress={() => router.back()}
        style={styles.scrim}
      />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        <View style={styles.grabber} />
        <View style={styles.head}>
          <Text variant="displayM" numberOfLines={1} style={styles.title}>
            Asignar a…
          </Text>
          {selected.length > 0 ? (
            <Text variant="numS" color="textBody">
              {`${selected.length} ${selected.length === 1 ? 'elegido' : 'elegidos'}`}
            </Text>
          ) : null}
        </View>
        {body}
      </View>
    </View>
  );
}

const SHEET_TOP = 120;

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: SHEET_TOP,
    bottom: 0,
    gap: space.md,
    paddingTop: space.sm,
    paddingHorizontal: space.lg,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.borderRaised,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.borderStrong,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
  },
  title: { flexShrink: 1 },
  searchBox: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
  },
  searchInput: { ...inputType.bodyInput, flex: 1, minHeight: hit.min, color: colors.textPrimary },
  scroll: { flexGrow: 0, flexShrink: 1 },
  group: { borderRadius: radii.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  none: { paddingVertical: space.lg },
  row: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md + 2,
  },
  rowDivider: { borderTopWidth: stroke.hairline, borderTopColor: colors.border },
  rowPressed: { opacity: 0.7 },
  texts: { flex: 1, minWidth: 0 },
});
