import type { RoutineListItem } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { firstNameOf } from '../../lib/coach/names';
import { colors, radii, space } from '../../theme';
import { Button } from '../Button';
import { Text } from '../Text';

import { Avatar } from './Avatar';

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
      <View style={styles.who}>
        <Avatar name={coach} size={28} />
        <Text variant="label" color="accent" numberOfLines={1} style={styles.label}>
          {`Programa nuevo de ${firstNameOf(coach)}`}
        </Text>
      </View>
      <Text variant="title" numberOfLines={2}>
        {routine.name}
      </Text>
      {replaces ? (
        <Text variant="bodyS" color="textBody">
          {`Reemplaza a «${replaces}».`}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          title="Ver"
          variant="secondary"
          size="sm"
          accessibilityLabel={`Ver ${routine.name}`}
          onPress={onView}
          style={styles.view}
        />
        <Button
          title="Empezar a usarlo"
          size="sm"
          accessibilityLabel={`Empezar a usar ${routine.name}`}
          onPress={onStart}
          style={styles.start}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.md - 2,
    padding: space.lg,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { flexShrink: 1 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  view: { flex: 1 },
  start: { flex: 1.4 },
});
