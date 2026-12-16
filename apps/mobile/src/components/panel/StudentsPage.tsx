import { useRouter } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { useCoach } from '../../lib/coach/CoachProvider';
import { weekStartIso } from '../../lib/coach/students';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { sidebarCompact } from '../../lib/panel/mode';
import {
  CHIP_LABEL,
  CHIPS,
  chipCounts,
  moveActive,
  programNames,
  visibleStudents,
  weekRangeLabel,
  weekStats,
  type StudentChip,
} from '../../lib/panel/students';
import { useTableKeys } from '../../lib/panel/useTableKeys';
import { useNow } from '../../lib/useNow';
import { colors, radii, space, stroke, type } from '../../theme';
import { PanelEmpty } from './PanelEmpty';
import { Button } from '../Button';
import { ErrorState } from '../ErrorState';
import { Icon } from '../icons';
import { LoadingState } from '../LoadingState';
import { Text } from '../Text';

import { AssignDialog } from './AssignDialog';
import { InviteDialog } from './InviteDialog';
import { StudentTable } from './StudentTable';
import { WeekStats } from './WeekStats';

/** Alumnos of the panel (design/W2): week numbers, quick filters, search and the student table. */
export function StudentsPage() {
  const router = useRouter();
  const { client } = useCoach();
  const { width } = useWindowDimensions();
  const compact = sidebarCompact(width);
  const now = useNow(60_000);
  const weekStart = weekStartIso(new Date(now));
  const links = useCoachLoad(`students:${weekStart}`, () => client.students(weekStart));
  const [chip, setChipState] = useState<StudentChip>('all');
  const [program, setProgramState] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [search, setSearchState] = useState('');
  const [active, setActive] = useState(-1);
  // The highlighted row follows the list: a filter or a search starts again from the top.
  const setChip = (c: StudentChip) => (setChipState(c), setActive(-1));
  const setProgram = (p: string | null) => (setProgramState(p), setActive(-1));
  const setSearch = (q: string) => (setSearchState(q), setActive(-1));
  const [inviting, setInviting] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);

  const students = links.view?.data.students ?? null;
  const shown = useMemo(
    () => visibleStudents(students ?? [], { chip, program, search }, now),
    [students, chip, program, search, now],
  );
  const counts = useMemo(() => chipCounts(students ?? [], now), [students, now]);
  const programs = useMemo(() => programNames(students ?? []), [students]);

  const open = (userId: string) => router.push(`/alumnos/${userId}`);
  useTableKeys(
    {
      onSearch: () => searchRef.current?.focus(),
      onArrow: (key) => {
        searchRef.current?.blur();
        setActive((a) => moveActive(a, key, shown.length));
      },
      onEnter: () => {
        const row = shown[active];
        if (row) open(row.userId);
      },
      onEscape: () => {
        setMenu(false);
        if (search) setSearch('');
        else setActive(-1);
        searchRef.current?.blur();
      },
    },
    !inviting && !assigning,
  );

  if (!students) {
    if (links.loading && !links.failure) return <LoadingState />;
    return (
      <ErrorState
        message={
          links.failure === 'offline'
            ? 'Sin señal. Los alumnos se bajan de internet; probá cuando vuelva.'
            : 'No pudimos cargar tus alumnos.'
        }
        onRetry={links.reload}
      />
    );
  }

  const stats = weekStats(students, now);
  const empty = students.length === 0;

  return (
    <View style={[styles.root, styles.content, compact && styles.contentCompact]}>
      <View style={styles.header}>
        <View style={styles.titles}>
          <Text variant="panelEyebrow" color="textSecondary">
            {weekRangeLabel(new Date(now))}
          </Text>
          <Text variant="panelPageTitle" accessibilityRole="header">
            Alumnos
          </Text>
        </View>
        {empty ? null : (
          <View style={styles.actions}>
            <Button
              size="sm"
              variant="secondary"
              icon="routines"
              title="Asignar programa"
              fullWidth={false}
              onPress={() => setAssigning(true)}
            />
            <Button
              size="sm"
              icon="add"
              title="Invitar alumno"
              fullWidth={false}
              onPress={() => setInviting(true)}
            />
          </View>
        )}
      </View>

      {empty ? (
        <PanelEmpty
          icon="students"
          title="Todavía no tenés alumnos"
          text="Invitá al primero con un código o un link. Mientras tanto, podés ir armando tus programas."
          actions={[
            { title: 'Invitar alumno', icon: 'add', onPress: () => setInviting(true) },
            {
              title: 'Armar un programa',
              icon: 'routines',
              variant: 'secondary',
              onPress: () => router.push('/programas'),
            },
          ]}
        />
      ) : (
        <>
          {compact ? null : <WeekStats stats={stats} />}
          <View style={styles.filters}>
            {CHIPS.map((c) => (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityState={{ selected: chip === c }}
                accessibilityLabel={`${CHIP_LABEL[c]}, ${counts[c]}`}
                onPress={() => setChip(c)}
                style={[styles.chip, chip === c && styles.chipOn]}
              >
                <Text variant="panelChip" color={chip === c ? 'onAccent' : 'textBody'}>
                  {CHIP_LABEL[c]}
                </Text>
                <Text
                  variant="panelCount"
                  color={chip === c ? 'onAccent' : 'textBody'}
                  style={styles.chipCount}
                >
                  {counts[c]}
                </Text>
              </Pressable>
            ))}
            <View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Programa: ${program ?? 'todos'}`}
                accessibilityState={{ expanded: menu }}
                onPress={() => setMenu((m) => !m)}
                style={[styles.chip, styles.programChip]}
              >
                <Text variant="panelChip" color="textBody" numberOfLines={1}>
                  {`Programa: ${program ?? 'todos'}`}
                </Text>
                <Icon name="chevronDown" size={14} color="textBody" />
              </Pressable>
              {menu ? (
                <View style={styles.menu} accessibilityRole="menu">
                  {[null, ...programs].map((p) => (
                    <Pressable
                      key={p ?? 'todos'}
                      accessibilityRole="menuitem"
                      accessibilityState={{ selected: p === program }}
                      onPress={() => {
                        setProgram(p);
                        setMenu(false);
                      }}
                      style={[styles.menuItem, p === program && styles.menuItemOn]}
                    >
                      <Text variant="panelCell" color="textPrimary" numberOfLines={1}>
                        {p ?? 'Todos los programas'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
            <View style={[styles.search, compact && styles.searchCompact]}>
              <Icon name="search" size={18} color="textTertiary" />
              <TextInput
                ref={searchRef}
                value={search}
                onChangeText={setSearch}
                placeholder="Buscar alumno"
                placeholderTextColor={colors.textTertiary}
                accessibilityLabel="Buscar alumno"
                selectionColor={colors.accent}
                autoCorrect={false}
                style={styles.searchInput}
              />
              <View style={styles.key}>
                <Text variant="panelKey">/</Text>
              </View>
            </View>
          </View>

          {shown.length > 0 ? (
            <StudentTable
              students={shown}
              nowMs={now}
              compact={compact}
              activeIndex={active}
              onOpen={(s) => open(s.userId)}
            />
          ) : (
            <Text variant="bodyM" color="textBody" style={styles.none}>
              {search ? 'Nadie se llama así entre tus alumnos.' : 'No hay alumnos con ese filtro.'}
            </Text>
          )}
          <Text variant="hint" color="textTertiary">
            {compact
              ? 'Primero, quien entrenó menos esta semana. Tocá una fila para abrir la ficha.'
              : 'Primero, quien entrenó menos esta semana. Tocá una fila para abrir la ficha; ↑ ↓ para moverte y Enter para abrir.'}
          </Text>
        </>
      )}
      {assigning ? <AssignDialog onClose={() => setAssigning(false)} /> : null}
      {inviting ? <InviteDialog onClose={() => setInviting(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, backgroundColor: colors.background },
  content: { paddingVertical: 28, paddingHorizontal: 36, gap: 20 },
  contentCompact: { paddingVertical: 22, paddingHorizontal: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 20,
  },
  titles: { gap: 6, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: 10 },
  filters: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.sm,
    zIndex: 2,
  },
  chip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: stroke.regular,
    borderColor: colors.borderStrong,
  },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipCount: { opacity: 0.7 },
  programChip: { paddingHorizontal: 12, gap: 6, maxWidth: 260 },
  menu: {
    position: 'absolute',
    top: 42,
    left: 0,
    minWidth: 220,
    maxHeight: 320,
    paddingVertical: 6,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: stroke.hairline,
    borderColor: colors.borderRaised,
    zIndex: 5,
  },
  menuItem: { height: 38, paddingHorizontal: 14, justifyContent: 'center' },
  menuItemOn: { backgroundColor: colors.border },
  search: {
    marginLeft: 'auto',
    width: 260,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radii.lg - 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  searchCompact: { width: 220 },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: colors.textPrimary,
    fontFamily: type.bodyM.fontFamily,
    fontSize: type.bodyM.fontSize,
    padding: 0,
    outlineWidth: 0,
  },
  key: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radii.sm - 2,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  none: { textAlign: 'center', paddingVertical: space.xxl },
});
