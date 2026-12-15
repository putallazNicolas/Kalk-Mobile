import { StyleSheet, View } from 'react-native';

import { colors, radii, space } from '../../theme';
import { Button } from '../Button';
import { Icon, type IconName } from '../icons';
import { Text } from '../Text';

export interface PanelEmptyAction {
  title: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
}

/**
 * Empty state of a panel page (design/W5 «Profe sin alumnos», «Alumno sin entrenos»): a round icon,
 * the title, one line of what to do and up to two buttons. `small` is the one inside a card (ficha).
 */
export function PanelEmpty({
  icon,
  title,
  text,
  actions,
  small = false,
}: {
  icon: IconName;
  title: string;
  text: string;
  actions: readonly PanelEmptyAction[];
  small?: boolean;
}) {
  return (
    <View style={styles.root} accessibilityLabel={title}>
      <View style={[styles.circle, small ? styles.circleSmall : styles.circleBig]}>
        <Icon name={icon} size={small ? 26 : 34} color="textSecondary" />
      </View>
      <Text
        variant={small ? 'panelEmptyTitleSmall' : 'panelEmptyTitle'}
        style={styles.center}
        accessibilityRole="header"
      >
        {title}
      </Text>
      <Text
        variant={small ? 'authBody' : 'body'}
        color="textBody"
        style={[styles.center, small ? styles.textSmall : styles.text]}
      >
        {text}
      </Text>
      <View style={styles.actions}>
        {actions.map((a) => (
          <Button
            key={a.title}
            title={a.title}
            icon={a.icon}
            onPress={a.onPress}
            disabled={a.disabled}
            variant={a.variant === 'secondary' ? 'secondary' : 'primary'}
            size={small ? 'sm' : 'md'}
            style={small ? undefined : styles.action}
          />
        ))}
      </View>
    </View>
  );
}

/** «Todavía no entrenó» (design/W5, inside the ficha of a student): the first thing to do is assign. */
export function NoWorkoutsEmpty({
  firstName,
  onAssign,
}: {
  firstName: string;
  onAssign: () => void;
}) {
  return (
    <PanelEmpty
      small
      icon="history"
      title="Todavía no entrenó"
      text={`Cuando ${firstName} haga su primer entreno, aparece acá con lo que cambió respecto del programa.`}
      actions={[{ title: 'Asignarle un programa', onPress: onAssign, icon: 'routines' }]}
    />
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg },
  circle: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBig: { width: 84, height: 84, borderRadius: radii.pill },
  circleSmall: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  center: { textAlign: 'center' },
  text: { maxWidth: 460 },
  textSmall: { maxWidth: 420 },
  action: { height: 48 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
});
