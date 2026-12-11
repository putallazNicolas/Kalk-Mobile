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
  SheetHeader,
  Text,
} from '../../components';
import { Avatar } from '../../components/coach/Avatar';
import { useRepositories } from '../../data/DataProvider';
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
  const repos = useRepositories();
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
      const results = await Promise.all(chunk.map((p) => client.listAssignments(p.userId)));
      for (const [k, person] of chunk.entries()) {
        const res = results[k];
        // Not knowing a student's program is no reason to hide them: they still can be picked.
        const list = res?.ok ? res.value.assignments : [];
        const latest = [...list].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
        students.push({
          userId: person.userId,
          displayName: person.displayName,
          email: person.email,
          ...(latest ? { programName: latest.name } : {}),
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
        <View style={styles.search}>
          <View style={styles.searchBox}>
            <Icon name="search" size={18} color="textSecondary" />
            <TextInput
              accessibilityLabel="Buscar alumno"
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar alumno"
              placeholderTextColor={colors.textDisabled}
              selectionColor={colors.accent}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              style={styles.searchInput}
            />
          </View>
        </View>
        <ScrollView
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {shown.length === 0 ? (
            <Text variant="bodyS" color="textSecondary" style={styles.none}>
              Ningún alumno coincide con «{query.trim()}».
            </Text>
          ) : null}
          {shown.map((s) => {
            const on = selected.includes(s.userId);
            return (
              <Pressable
                key={s.userId}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${s.displayName}, ${s.programName ? `programa ${s.programName}` : 'sin programa'}`}
                onPress={() => toggle(s.userId)}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <SelectCheck selected={on} tone="bone" />
                <Avatar name={s.displayName} />
                <View style={styles.texts}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {s.displayName}
                  </Text>
                  <Text variant="caption" numberOfLines={1}>
                    {s.programName ? `Programa: ${s.programName}` : 'Sin programa'}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          <Button
            title={
              selected.length === 0
                ? 'Elegí alumnos'
                : `Seguir · ${selected.length} ${selected.length === 1 ? 'alumno' : 'alumnos'}`
            }
            disabled={selected.length === 0}
            onPress={next}
          />
        </View>
      </>
    );

  return (
    <View style={styles.sheet}>
      <SheetHeader
        eyebrow={state.status === 'ready' ? state.routineName : undefined}
        title="Asignar a…"
        subtitle={
          selected.length === 0
            ? undefined
            : `${selected.length} ${selected.length === 1 ? 'elegido' : 'elegidos'}`
        }
        bordered
      />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surfaceRaised },
  search: { paddingHorizontal: space.lg, paddingVertical: space.md },
  searchBox: {
    minHeight: hit.min + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  searchInput: { ...inputType.bodyInput, flex: 1, minHeight: hit.min, color: colors.textPrimary },
  list: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  none: { paddingVertical: space.lg },
  row: {
    minHeight: hit.row + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderBottomWidth: stroke.hairline,
    borderBottomColor: colors.border,
  },
  rowPressed: { opacity: 0.7 },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.border,
  },
});
