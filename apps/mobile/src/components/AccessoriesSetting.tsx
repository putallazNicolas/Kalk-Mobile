import type { Accessory } from '@gym/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useRepositories } from '../data/DataProvider';
import { useFocusAsync } from '../data/useFocusAsync';
import { attempt } from '../lib/errors';
import { haptics } from '../lib/haptics';
import { defaultPatternsLabel } from '../lib/movement';
import { colors, hit, radii, space, stroke } from '../theme';

import { Icon } from './icons';
import { PressableScale } from './PressableScale';
import { SelectCheck } from './SelectCheck';
import { Switch } from './Switch';
import { Text } from './Text';

interface AccessoriesSettingProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
}

/**
 * "Accesorios por serie" in Perfil (design/AC1, S9 §3 AccessoryPicker): the switch and, when it
 * is on, the list of accessories with a bone check each ("los que usás", no limit), the exercise
 * type where each one shows by default and "Crear accesorio". Every tick is saved at once.
 */
export function AccessoriesSetting({ enabled, onEnabledChange }: AccessoriesSettingProps) {
  const repos = useRepositories();
  const router = useRouter();
  const { data } = useFocusAsync(() => repos.accessories.list(), []);
  // Ticks shown before the save (and the next reload) confirms them.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const items = (data ?? []).map((a) =>
    a.id in ticks ? { ...a, isVisible: ticks[a.id] === true } : a,
  );
  const chosen = items.filter((a) => a.isVisible).length;

  async function toggle(accessory: Accessory) {
    haptics.selection();
    const isVisible = !accessory.isVisible;
    setTicks((t) => ({ ...t, [accessory.id]: isVisible }));
    const saved = await attempt(() => repos.accessories.update(accessory.id, { isVisible }));
    if (!saved) setTicks((t) => ({ ...t, [accessory.id]: !isVisible }));
  }

  return (
    <View>
      <View style={styles.card}>
        <View style={styles.switchRow}>
          <View style={styles.switchTexts}>
            <Text variant="bodyStrong">Accesorios por serie</Text>
            <Text variant="caption" color="textSecondary">
              Botones en cada serie para marcar con qué la hiciste: straps, muñequeras…
            </Text>
          </View>
          <Switch
            accessibilityLabel="Accesorios por serie"
            value={enabled}
            onValueChange={(v) => {
              haptics.light();
              onEnabledChange(v);
            }}
          />
        </View>
        {enabled ? (
          <View testID="accessory-picker">
            <View style={styles.listHeader}>
              <Text variant="label" color="textSecondary">
                Cuáles usás · sin límite
              </Text>
              <Text variant="numS" color="textBody">
                {chosen === 1 ? '1 elegido' : `${chosen} elegidos`}
              </Text>
            </View>
            {items.map((a) => (
              <PressableScale
                key={a.id}
                accessibilityRole="checkbox"
                accessibilityLabel={a.name}
                accessibilityState={{ checked: a.isVisible }}
                onPress={() => void toggle(a)}
                style={[styles.row, !a.isVisible && styles.rowOff]}
              >
                <SelectCheck selected={a.isVisible} tone="bone" />
                <Text variant="bodyStrong" style={styles.name} numberOfLines={1}>
                  {a.name}
                </Text>
                <Text variant="hint" color="textTertiary" numberOfLines={1} style={styles.pattern}>
                  {defaultPatternsLabel(a.defaultPatterns)}
                </Text>
              </PressableScale>
            ))}
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Crear accesorio"
              onPress={() => router.push('/accesorio/nuevo')}
              style={[styles.row, styles.create]}
            >
              <Icon name="add" size={18} color="textBody" strokeWidth={2.6} />
              <Text variant="buttonS" color="textBody">
                Crear accesorio
              </Text>
            </PressableScale>
          </View>
        ) : null}
      </View>
      {enabled ? (
        <Text variant="hint" color="textTertiary" style={styles.footnote}>
          Podés elegir todos. A la derecha, en qué ejercicios aparece cada uno de entrada. En cada
          ejercicio entran hasta 3, para no tapar los números.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  switchRow: {
    minHeight: hit.row,
    paddingVertical: space.md + 1,
    paddingLeft: 14,
    paddingRight: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  switchTexts: { flex: 1, gap: 3 },
  listHeader: {
    paddingTop: space.md - 2,
    paddingBottom: space.xs,
    paddingHorizontal: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.divider,
  },
  row: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  rowOff: { opacity: 0.55 },
  name: { flexShrink: 0 },
  pattern: { flex: 1, textAlign: 'right' },
  create: { borderTopWidth: stroke.hairline, borderTopColor: colors.divider },
  footnote: { marginTop: space.sm + 2 },
});
