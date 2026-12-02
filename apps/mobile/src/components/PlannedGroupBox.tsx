import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { restLabel } from '../lib/planFormat';
import { colors, hit, radii, space, stroke } from '../theme';

import { ActionMenu, type MenuAnchor } from './ActionMenu';
import { Icon } from './icons';
import { MoveArrows } from './MoveArrows';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

interface PlannedGroupBoxProps {
  /** "SUPERSERIE A" / "CIRCUITO B". */
  title: string;
  restBetweenExercises: number;
  restBetweenRounds: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** Moves the whole block. */
  onMove: (delta: -1 | 1) => void;
  onOpenRests: () => void;
  /** Undefined when the group is full. */
  onAddMembers?: () => void;
  onUngroup: () => void;
  /** The member rows. */
  children: ReactNode;
}

/**
 * Frame of a planned group (design/S8 PlannedGroupBox): link icon, kind and letter, rests chip
 * ("1:00 · 3:00", opens the GroupSheet), ⋯ menu and the block's up/down arrows. The member rows go
 * inside and carry their own A1/A2 badge.
 */
export function PlannedGroupBox({
  title,
  restBetweenExercises,
  restBetweenRounds,
  canMoveUp,
  canMoveDown,
  onMove,
  onOpenRests,
  onAddMembers,
  onUngroup,
  children,
}: PlannedGroupBoxProps) {
  const [menu, setMenu] = useState(false);
  const [anchor, setAnchor] = useState<MenuAnchor | undefined>(undefined);
  const more = useRef<ComponentRef<typeof View>>(null);
  const { width } = useWindowDimensions();
  const rests = `${restLabel(restBetweenExercises)} · ${restLabel(restBetweenRounds)}`;

  function openMenu() {
    setMenu(true);
    more.current?.measureInWindow((x, y, w, h) =>
      setAnchor({ top: y + h, right: width - (x + w) }),
    );
  }

  return (
    <View style={styles.box}>
      <View style={styles.header}>
        <Icon name="link" size={18} color="textBody" strokeWidth={2.2} />
        <Text variant="label" color="textSecondary" style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Descansos del grupo: ${rests}. Cambiar`}
          onPress={onOpenRests}
          style={styles.chip}
        >
          <Icon name="clock" size={14} color="textSecondary" />
          <Text variant="numS" color="textBody">
            {rests}
          </Text>
        </PressableScale>
        <View ref={more} collapsable={false}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`Más opciones de ${title}`}
            onPress={openMenu}
            style={styles.more}
          >
            <Icon name="more" size={20} color="textBody" />
          </PressableScale>
        </View>
      </View>
      <View style={styles.body}>
        <View style={styles.members}>{children}</View>
        <View style={styles.arrows}>
          <MoveArrows
            name={title}
            framed
            canMoveUp={canMoveUp}
            canMoveDown={canMoveDown}
            onMove={onMove}
          />
        </View>
      </View>
      <ActionMenu
        visible={menu}
        anchor={anchor}
        onClose={() => setMenu(false)}
        items={[
          {
            label: 'Agregar al grupo',
            icon: 'add',
            disabled: !onAddMembers,
            onPress: () => onAddMembers?.(),
          },
          { label: 'Desagrupar', icon: 'trash', destructive: true, onPress: onUngroup },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radii.xl,
    borderWidth: stroke.regular,
    borderColor: colors.borderStrong,
    padding: space.sm,
    gap: space.sm,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.xs },
  title: { flex: 1, minWidth: 0 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: hit.min,
    paddingHorizontal: space.sm + 2,
    borderRadius: radii.md + 2,
    backgroundColor: colors.background,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  more: { width: hit.min, height: hit.min, alignItems: 'center', justifyContent: 'center' },
  body: { flexDirection: 'row', alignItems: 'stretch', gap: space.sm },
  members: { flex: 1, minWidth: 0, gap: space.sm },
  arrows: { justifyContent: 'center' },
});
