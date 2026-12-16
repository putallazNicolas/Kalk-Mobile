import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, space } from '../../theme';
import { Avatar } from '../coach/Avatar';
import { Icon } from '../icons';
import { IconButton } from '../IconButton';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

/**
 * Header of the student profile (design/W3): back, avatar 56, the name at 40 pt, «Cambiar programa»
 * and ⋯ with «Quitar alumno» (P9).
 */
export function ProfileHeader({
  name,
  sub,
  onBack,
  onChangeProgram,
  onRemove,
}: {
  name: string;
  sub: string;
  onBack: () => void;
  onChangeProgram: () => void;
  onRemove: () => void;
}) {
  const [menu, setMenu] = useState(false);
  return (
    <View style={styles.row}>
      <IconButton round glyph="chevronLeft" label="Volver a Alumnos" onPress={onBack} />
      <Avatar name={name} size={56} />
      <View style={styles.texts}>
        <Text variant="panelTitle" numberOfLines={1} accessibilityRole="header">
          {name}
        </Text>
        <Text variant="caption" color="textSecondary" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Cambiar programa"
        onPress={onChangeProgram}
        style={styles.change}
      >
        <Text variant="authRowTitle">Cambiar programa</Text>
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Más opciones"
        accessibilityState={{ expanded: menu }}
        onPress={() => setMenu(true)}
        style={styles.more}
      >
        <Text variant="displayM">⋯</Text>
      </PressableScale>
      <Modal transparent visible={menu} animationType="none" onRequestClose={() => setMenu(false)}>
        <Pressable
          accessibilityLabel="Cerrar el menú"
          style={styles.backdrop}
          onPress={() => setMenu(false)}
        >
          <View style={styles.menu} accessibilityRole="menu">
            <Pressable
              accessibilityRole="menuitem"
              accessibilityLabel="Quitar alumno"
              onPress={() => {
                setMenu(false);
                onRemove();
              }}
              style={styles.item}
            >
              <Icon name="trash" size={18} color="danger" />
              <Text variant="authRowTitle" color="danger">
                Quitar alumno
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  change: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: radii.lg - 2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  more: {
    width: 44,
    height: 44,
    borderRadius: radii.lg - 2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: { flex: 1 },
  menu: {
    position: 'absolute',
    top: 92,
    right: 36,
    minWidth: 220,
    padding: 6,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderRaised,
  },
  item: {
    height: 44,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    borderRadius: radii.md,
  },
});
