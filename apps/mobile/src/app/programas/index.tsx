import type { ID, RoutineDetail } from '@gym/core';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AssignDialog } from '../../components/panel/AssignDialog';
import { Icon } from '../../components/icons';
import { LoadingState } from '../../components/LoadingState';
import { PanelEmpty } from '../../components/panel/PanelEmpty';
import { Text } from '../../components/Text';
import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { normalizeSearch } from '../../lib/coach/students';
import { programMeta, routineEdited } from '../../lib/panel/programList';
import { createRoutineBuilder } from '../../lib/panel/builder';
import { notifyCountersChanged } from '../../lib/panel/countersBus';
import { usePanelMode } from '../../lib/panel/mode';
import { useSlashFocus } from '../../lib/panel/useSlashFocus';
import { colors, radii, space } from '../../theme';

/** Panel · Programas (design/W4 «Programas · Duplicar una rutina»): the coach's own routines. */
export default function ProgramasRoute() {
  if (usePanelMode() !== 'panel') return <Redirect href="/rutinas" />;
  return <Programas />;
}

function Programas() {
  const router = useRouter();
  const repos = useRepositories();
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [menuId, setMenuId] = useState<ID | null>(null);
  const [assignId, setAssignId] = useState<ID | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const search = useRef<{ focus: () => void } | null>(null);
  useSlashFocus(() => search.current?.focus());

  const load = useAsync<RoutineDetail[]>(async () => {
    const items = await repos.routines.list();
    const details = await Promise.all(
      items.filter((r) => !r.readOnly).map((r) => repos.routines.getById(r.id)),
    );
    return details.filter((d): d is RoutineDetail => d !== null);
  }, [repos, version]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const all = load.data ?? [];
  const needle = normalizeSearch(query);
  const rows = needle ? all.filter((r) => normalizeSearch(r.name).includes(needle)) : all;

  async function create() {
    try {
      const made = await repos.routines.create({ name: 'Programa nuevo' });
      notifyCountersChanged();
      router.push({
        pathname: '/programas/[routineId]',
        params: { routineId: made.id, nueva: '1' },
      });
    } catch {
      setFailure('No pudimos crear el programa. Probá de nuevo.');
    }
  }
  async function duplicate(id: ID) {
    setMenuId(null);
    try {
      await createRoutineBuilder(repos).duplicateRoutine(id);
      notifyCountersChanged();
      setVersion((v) => v + 1);
    } catch {
      setFailure('No pudimos duplicar la rutina. Probá de nuevo.');
    }
  }
  async function archive(id: ID) {
    setMenuId(null);
    try {
      await repos.routines.update(id, { archived: true });
      notifyCountersChanged();
      setVersion((v) => v + 1);
    } catch {
      setFailure('No pudimos archivar la rutina. Probá de nuevo.');
    }
  }

  return (
    <View style={styles.root}>
      {menuId ? (
        <Pressable
          accessibilityLabel="Cerrar el menú"
          style={styles.overlay}
          onPress={() => setMenuId(null)}
        />
      ) : null}
      <View style={styles.header}>
        <View style={styles.headTexts}>
          <Text variant="panelEyebrow" color="textSecondary">
            LOS QUE ARMÁS VOS
          </Text>
          <Text variant="panelTitle" accessibilityRole="header">
            Programas
          </Text>
        </View>
        <View style={styles.search}>
          <Icon name="search" size={18} color="textSecondary" />
          <TextInput
            ref={(el) => {
              search.current = el as unknown as { focus: () => void } | null;
            }}
            accessibilityLabel="Buscar programa"
            placeholder="Buscar programa"
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.accent}
            value={query}
            onChangeText={setQuery}
            style={styles.searchInput}
          />
          <Text variant="panelKey" style={styles.key}>
            {' / '}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Programa nuevo"
          onPress={() => void create()}
          style={styles.create}
        >
          <Icon name="add" size={18} color="onAccent" />
          <Text variant="authRowTitle" color="onAccent">
            Programa nuevo
          </Text>
        </Pressable>
      </View>
      {assignId ? <AssignDialog routineId={assignId} onClose={() => setAssignId(null)} /> : null}
      {failure ? (
        <Text variant="caption" color="danger" accessibilityRole="alert">
          {failure}
        </Text>
      ) : null}
      {load.loading && !load.data ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <View style={styles.empty}>
          {needle ? (
            <Text variant="bodyM" color="textBody">
              Ningún programa se llama así.
            </Text>
          ) : (
            <PanelEmpty
              icon="routines"
              title="Todavía no tenés programas"
              text="Armá el primero y asignáselo a un alumno. Los programas que armes acá aparecen también en tu app."
              actions={[{ title: 'Programa nuevo', icon: 'add', onPress: () => void create() }]}
            />
          )}
        </View>
      ) : (
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.table} accessibilityRole="list">
            {rows.map((r, i) => (
              <View
                key={r.id}
                style={[styles.row, i > 0 && styles.divider, menuId === r.id && styles.raised]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir ${r.name}`}
                  onPress={() =>
                    router.push({ pathname: '/programas/[routineId]', params: { routineId: r.id } })
                  }
                  style={styles.rowMain}
                >
                  <Text variant="displayS" numberOfLines={1} style={styles.name}>
                    {r.name}
                  </Text>
                  <Text variant="caption" color="textBody" numberOfLines={1} style={styles.meta}>
                    {programMeta(r)}
                  </Text>
                  <Text
                    variant="caption"
                    color="textSecondary"
                    numberOfLines={1}
                    style={styles.edited}
                  >
                    {routineEdited(r.updatedAt, now)}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Más opciones de ${r.name}`}
                  accessibilityState={{ expanded: menuId === r.id }}
                  onPress={() => setMenuId(menuId === r.id ? null : r.id)}
                  style={styles.more}
                >
                  <Icon name="more" size={20} color="textSecondary" />
                </Pressable>
                {menuId === r.id ? (
                  <View style={styles.menu} accessibilityRole="menu">
                    <MenuItem
                      label="Abrir"
                      onPress={() => {
                        setMenuId(null);
                        router.push({
                          pathname: '/programas/[routineId]',
                          params: { routineId: r.id },
                        });
                      }}
                    />
                    <MenuItem label="Duplicar rutina" onPress={() => void duplicate(r.id)} />
                    <MenuItem
                      label="Asignar a alumnos"
                      onPress={() => {
                        setMenuId(null);
                        setAssignId(r.id);
                      }}
                    />
                    <MenuItem label="Archivar" danger onPress={() => void archive(r.id)} />
                  </View>
                ) : null}
              </View>
            ))}
          </View>
          <Text variant="caption" color="textTertiary" style={styles.note}>
            Son las mismas rutinas que ves en la pestaña Rutinas de la app. «⋯ → Duplicar» arma la
            de otro alumno a partir de una que ya tenés.
          </Text>
        </ScrollView>
      )}
    </View>
  );
}

function MenuItem({
  label,
  onPress,
  danger,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.item}
    >
      <Text variant="authRowTitleSemi" color={danger ? 'danger' : 'textPrimary'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    paddingTop: 28,
    paddingHorizontal: 36,
    paddingBottom: 24,
    gap: space.lg,
    backgroundColor: colors.background,
  },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 10 },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  headTexts: { flex: 1, minWidth: 0, gap: 2 },
  search: {
    width: 240,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 14,
    borderRadius: radii.lg - 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, minWidth: 0, color: colors.textPrimary, fontSize: undefined },
  key: { backgroundColor: colors.border, borderRadius: radii.badge, overflow: 'hidden' },
  create: {
    height: 44,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.accent,
  },
  scroll: { flex: 1, minHeight: 0 },
  table: { backgroundColor: colors.surface, borderRadius: radii.xl },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60 },
  raised: { zIndex: 20 },
  divider: { borderTopWidth: 1, borderTopColor: colors.divider },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingLeft: 18,
    paddingVertical: 14,
  },
  name: { flex: 3, minWidth: 0 },
  meta: { flex: 2, minWidth: 0 },
  edited: { flex: 2, minWidth: 0 },
  more: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  menu: {
    position: 'absolute',
    top: 48,
    right: 14,
    width: 220,
    padding: 6,
    zIndex: 30,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderRaised,
  },
  item: { height: 40, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radii.md },
  note: { paddingTop: space.lg },
  empty: { paddingVertical: space.xxl },
});
