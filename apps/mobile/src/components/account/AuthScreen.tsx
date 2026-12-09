import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { androidLook } from '../../lib/account/platformLook';
import { colors, radii, space } from '../../theme';
import { DevKeyboard } from '../DevKeyboard';
import { Icon } from '../icons';
import { Text } from '../Text';

interface AuthScreenProps {
  children: ReactNode;
  /** The KeyboardDock with the buttons, pinned to the bottom. */
  footer?: ReactNode;
  /** Shows the back button (iOS: 44 pt circle; Android: bare 48 pt arrow). */
  onBack?: () => void;
  /** Android top bar title next to the arrow (A6 Cuenta); iOS draws the big title in the content. */
  barTitle?: string;
  /** Orange radial glow at the top: only the welcome screen (design/S11 AuthScreen). */
  glow?: boolean;
  /** Horizontal padding: 24 on the welcome screen, 16 on A2/A3/A9. */
  gutter?: number;
  /** Space above the content: 8 under a back button (A2, A3), 72 on the welcome screen, 0 on A9. */
  topSpace?: number;
}

/** AuthScreen (design/S11): the frame of A1 to A4 and A9: no tab bar, big title below. */
export function AuthScreen({
  children,
  footer,
  onBack,
  barTitle,
  glow = false,
  gutter = space.lg,
  topSpace,
}: AuthScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {glow ? <Glow /> : null}
      {onBack ? <BackRow onBack={onBack} title={barTitle} /> : null}
      <View
        style={[
          styles.content,
          { paddingHorizontal: gutter, paddingTop: topSpace ?? (onBack ? space.sm : 0) },
        ]}
      >
        {children}
      </View>
      {footer}
      <DevKeyboard />
    </View>
  );
}

function BackRow({ onBack, title }: { onBack: () => void; title?: string }) {
  return (
    <View style={[styles.backRow, androidLook ? styles.backRowAndroid : null]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Volver"
        onPress={onBack}
        hitSlop={4}
        style={androidLook ? styles.backAndroid : styles.backIos}
      >
        {androidLook ? (
          <Icon name="arrowLeft" size={24} />
        ) : (
          <Icon name="chevronLeft" size={22} strokeWidth={2.6} />
        )}
      </Pressable>
      {androidLook && title ? (
        <Text variant="appBarTitle" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
    </View>
  );
}

const GLOW_HEIGHT = 420;

/** radial-gradient(120% 80% at 50% 0%, accent 16%, transparent 70%) over 393 x 420 (design/A1). */
const GLOW_WIDTH = 393;
function Glow() {
  return (
    <View pointerEvents="none" style={styles.glow}>
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${GLOW_WIDTH} ${GLOW_HEIGHT}`}
        preserveAspectRatio="none"
      >
        <Defs>
          <RadialGradient
            id="glow"
            cx={0}
            cy={0}
            r={1}
            gradientUnits="userSpaceOnUse"
            // A unit circle stretched into the ellipse (rx 120% of the width, ry 80% of the height).
            gradientTransform={`translate(${GLOW_WIDTH / 2} 0) scale(${GLOW_WIDTH * 1.2} ${GLOW_HEIGHT * 0.8})`}
          >
            <Stop offset="0" stopColor={colors.accent} stopOpacity={0.16} />
            <Stop offset="0.7" stopColor={colors.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={GLOW_WIDTH} height={GLOW_HEIGHT} fill="url(#glow)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1 },
  glow: { position: 'absolute', left: 0, right: 0, top: 0, height: GLOW_HEIGHT },
  backRow: { height: 52, paddingHorizontal: space.md, justifyContent: 'center' },
  backRowAndroid: {
    height: 56,
    paddingHorizontal: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: space.sm,
  },
  backIos: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.fillFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backAndroid: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
