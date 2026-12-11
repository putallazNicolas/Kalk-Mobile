import type { RoutineListItem } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { colors, radii, space, stroke } from '../../theme';
import { Button } from '../Button';
import { Text } from '../Text';

import { CoachBadge } from './CoachBadge';

interface NewProgramCardProps {
  routine: RoutineListItem;
  /** Name of the program in use, which this one replaces once started («Reemplaza a …»). */
  replaces?: string;
  onView: () => void;
  onStart: () => void;
}

/**
 * «Programa nuevo de Lucía» (design/S12 NewProgramCard, P7 "Hoy · programa nuevo", decision P-5a):
 * above today's card, until the student taps «Empezar a usarlo». The previous program keeps going
 * until then.
 */
export function NewProgramCard({ routine, replaces, onView, onStart }: NewProgramCardProps) {
  const coach = routine.authorName ?? 'tu profe';
  return (
    <View style={styles.card}>
      <CoachBadge name={coach} />
      <Text variant="label" color="accent">
        Programa nuevo
      </Text>
      <Text variant="displayS" numberOfLines={2}>
        {routine.name}
      </Text>
      <Text variant="caption">
        {routine.dayCount} {routine.dayCount === 1 ? 'día' : 'días'}
        {replaces ? ` · Reemplaza a «${replaces}»` : ''}
      </Text>
      <View style={styles.actions}>
        <View style={styles.half}>
          <Button
            title="Ver"
            variant="secondary"
            size="sm"
            accessibilityLabel={`Ver ${routine.name}`}
            onPress={onView}
          />
        </View>
        <View style={styles.half}>
          <Button
            title="Empezar a usarlo"
            size="sm"
            accessibilityLabel={`Empezar a usar ${routine.name}`}
            onPress={onStart}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.accentBorder,
  },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  half: { flex: 1 },
});
