import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useServices } from '../../data/DataProvider';
import { useFocusAsync } from '../../data/useFocusAsync';
import { useSettings } from '../../data/useSettings';
import { colors, hit, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

import { ExerciseAccessorySheet } from './ExerciseAccessorySheet';

interface AccessoriesRowProps {
  /** Catalog exercise id. */
  exerciseId: string;
  exerciseName: string;
}

/**
 * "Accesorios" in the exercise sheet of Armar día: opens the ExerciseAccessorySheet. Nothing while
 * "Accesorios por serie" is off.
 */
export function AccessoriesRow({ exerciseId, exerciseName }: AccessoriesRowProps) {
  const services = useServices();
  const enabled = useSettings().accessoriesEnabled;
  const [open, setOpen] = useState(false);
  const { data, reload } = useFocusAsync(
    () => services.getExerciseAccessories(exerciseId),
    [exerciseId],
  );
  if (!enabled) return null;
  const names = (data ?? []).map((a) => a.name).join(' · ');
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Accesorios: ${names || 'ninguno'}. Cambiar`}
        onPress={() => setOpen(true)}
        scaleTo={0.99}
        style={styles.row}
      >
        <View style={styles.text}>
          <Text variant="label">Accesorios</Text>
          <Text variant="caption" numberOfLines={1}>
            {names || 'Ninguno'}
          </Text>
        </View>
        <Icon name="chevron" size={20} color="textSecondary" strokeWidth={2.4} />
      </PressableScale>
      {open ? (
        <ExerciseAccessorySheet
          visible
          exerciseId={exerciseId}
          exerciseName={exerciseName}
          onSaved={reload}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: hit.cta + space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingLeft: space.md + 2,
    paddingRight: space.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  text: { flex: 1, gap: 1 },
});
