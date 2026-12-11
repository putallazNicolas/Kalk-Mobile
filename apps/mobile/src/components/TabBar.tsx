import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { androidLook } from '../lib/account/platformLook';
import { colors, hit, radii, space, stroke } from '../theme';

import { Icon, type IconName } from './icons';
import { Text } from './Text';

const TAB_ICONS: Record<string, IconName> = {
  index: 'today',
  rutinas: 'routines',
  progreso: 'progress',
  alumnos: 'students',
  perfil: 'profile',
};

const BAR_HEIGHT = hit.cta;
const INDICATOR_WIDTH = 28;
/** Android NavigationBar (design/S12): 80 pt, the active icon sits in a 56 × 32 pill of the accent at 22 %. */
const ANDROID_BAR_HEIGHT = 80;

/** Bottom tab bar per P01: accent indicator bar, accent icon + primary label when active. */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        androidLook && styles.barAndroid,
        {
          height: (androidLook ? ANDROID_BAR_HEIGHT : BAR_HEIGHT) + insets.bottom,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        // `href: null` hides a tab (Alumnos without coach mode).
        if ((descriptors[route.key]?.options as { href?: string | null }).href === null)
          return null;
        const focused = state.index === index;
        const title = descriptors[route.key]?.options.title;
        const label = typeof title === 'string' ? title : route.name;
        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
            onPress={onPress}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={styles.tab}
          >
            {focused && !androidLook ? <View style={styles.indicator} /> : null}
            {androidLook ? (
              <View style={[styles.pill, focused && styles.pillActive]}>
                <Icon
                  name={TAB_ICONS[route.name] ?? 'today'}
                  size={24}
                  color={focused ? 'textPrimary' : 'textSecondary'}
                />
              </View>
            ) : (
              <Icon
                name={TAB_ICONS[route.name] ?? 'today'}
                size={24}
                color={focused ? 'accent' : 'textTertiary'}
              />
            )}
            <Text variant="tab" color={focused ? 'textPrimary' : 'textTertiary'}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.divider,
  },
  tab: {
    flex: 1,
    minHeight: hit.min,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs - 1,
  },
  barAndroid: { backgroundColor: colors.surface, borderTopWidth: 0 },
  pill: {
    width: 56,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: { backgroundColor: colors.accentPill },
  indicator: {
    position: 'absolute',
    top: -stroke.hairline,
    width: INDICATOR_WIDTH,
    height: stroke.thick,
    backgroundColor: colors.accent,
  },
});
