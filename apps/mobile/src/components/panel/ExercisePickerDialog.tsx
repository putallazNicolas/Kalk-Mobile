import { MUSCLE_GROUP_LABELS, type Exercise } from '@gym/core';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { colors, inputType, radii, space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

const MAX_RESULTS = 40;

/**
 * «+ Ejercicio» of the builder: type to filter the library, ↑ ↓ to move, Enter to add, Esc to close
 * (the keyboard-only flow of design/W6). Same library and filter as the phone's picker.
 */
export function ExercisePickerDialog({
  visible,
  dayName,
  onPick,
  onClose,
}: {
  visible: boolean;
  dayName: string;
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
}) {
  const repos = useRepositories();
  const [search, setSearch] = useState('');
  const [at, setAt] = useState(0);
  const list = useAsync(
    () => (visible ? repos.exercises.list({ search }) : Promise.resolve([] as Exercise[])),
    [repos, search, visible],
  );
  const results = (list.data ?? []).slice(0, MAX_RESULTS);
  const index = Math.min(at, Math.max(0, results.length - 1));

  function close() {
    setSearch('');
    setAt(0);
    onClose();
  }
  function pick(e: Exercise | undefined) {
    if (!e) return;
    setSearch('');
    setAt(0);
    onPick(e);
  }
  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable style={styles.dismiss} accessibilityLabel="Cerrar" onPress={close} />
        <View style={styles.card} accessibilityViewIsModal>
          <Text variant="panelEyebrow" color="textSecondary">
            {`AGREGAR A ${dayName.toUpperCase()}`}
          </Text>
          <View style={styles.field}>
            <Icon name="search" size={18} color="textSecondary" />
            <TextInput
              autoFocus
              accessibilityLabel="Buscar ejercicio"
              placeholder="Buscar ejercicio"
              placeholderTextColor={colors.textTertiary}
              selectionColor={colors.accent}
              value={search}
              onChangeText={(t) => {
                setSearch(t);
                setAt(0);
              }}
              onKeyPress={(e) => {
                const ev = e.nativeEvent as { key?: string };
                const prevent = () =>
                  (e as unknown as { preventDefault?: () => void }).preventDefault?.();
                if (ev.key === 'ArrowDown') {
                  prevent();
                  setAt(Math.min(results.length - 1, index + 1));
                } else if (ev.key === 'ArrowUp') {
                  prevent();
                  setAt(Math.max(0, index - 1));
                } else if (ev.key === 'Enter') {
                  prevent();
                  pick(results[index]);
                } else if (ev.key === 'Escape') {
                  close();
                }
              }}
              style={styles.input}
            />
          </View>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.list}
            accessibilityRole="list"
          >
            {results.length === 0 && !list.loading ? (
              <Text variant="bodyM" color="textBody" style={styles.empty}>
                No hay ejercicios con ese nombre.
              </Text>
            ) : (
              results.map((e, i) => (
                <Pressable
                  key={e.id}
                  accessibilityRole="button"
                  accessibilityLabel={e.name}
                  accessibilityState={{ selected: i === index }}
                  onPress={() => pick(e)}
                  style={[styles.item, i === index && styles.itemOn]}
                >
                  <Text variant="authRowTitleSemi" numberOfLines={1} style={styles.itemName}>
                    {e.name}
                  </Text>
                  <Text variant="caption" color="textSecondary">
                    {MUSCLE_GROUP_LABELS[e.muscleGroup]}
                  </Text>
                </Pressable>
              ))
            )}
          </ScrollView>
          <Text variant="caption" color="textTertiary">
            Enter agrega el marcado · Esc cierra
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  dismiss: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  card: {
    width: 520,
    maxWidth: '100%',
    maxHeight: '90%',
    padding: 20,
    gap: space.md,
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderRaised,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingHorizontal: 14,
    height: 46,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  input: { ...inputType.bodyInput, flex: 1, minWidth: 0, color: colors.textPrimary },
  scroll: { maxHeight: 360 },
  list: { gap: 2 },
  item: {
    height: 44,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radii.md,
  },
  itemOn: { backgroundColor: colors.fillFaint },
  itemName: { flex: 1 },
  empty: { paddingVertical: space.lg },
});
