import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { colors, radii, space, stroke } from '../../theme';
import { Icon, type IconName } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

type Variant = 'primary' | 'secondary' | 'apple' | 'danger';

interface AuthButtonProps {
  title: string;
  onPress: () => void;
  /** primary: the only filled orange of the screen. secondary: outlined. apple: white. danger: red, for deleting the account. */
  variant?: Variant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
}

/** AuthButton (design/S11): 56 pt, full width, radius 14, label Barlow 800 at 17. */
export function AuthButton({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
}: AuthButtonProps) {
  const inactive = disabled || loading;
  const filled = variant !== 'secondary';
  const fg =
    inactive && filled
      ? colors.textDisabled
      : variant === 'apple'
        ? colors.onAccent
        : variant === 'primary' || variant === 'danger'
          ? colors.onAccent
          : colors.textPrimary;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={(pressed) => [
        styles.base,
        { height: 56 },
        variant === 'primary' && {
          backgroundColor: inactive
            ? colors.surfaceRaised
            : pressed
              ? colors.accentPressed
              : colors.accent,
        },
        variant === 'danger' && {
          backgroundColor: inactive ? colors.surfaceRaised : colors.danger,
        },
        variant === 'apple' && {
          backgroundColor: inactive ? colors.surfaceRaised : colors.textPrimary,
        },
        variant === 'secondary' && styles.secondary,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {variant === 'apple' ? (
            // Placeholder of the Apple logo (the real flow comes with the own app, behind `appleSignIn`).
            <View style={[styles.appleGlyph, { borderColor: fg }]} />
          ) : icon ? (
            <Icon
              name={icon}
              size={20}
              color={variant === 'primary' && !inactive ? 'onAccent' : 'textDisabled'}
              strokeWidth={2.2}
            />
          ) : null}
          <Text variant="authButton" style={{ color: fg }} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm + 2,
    borderRadius: radii.lg,
  },
  secondary: { borderWidth: stroke.regular, borderColor: colors.borderStrong },
  appleGlyph: { width: 18, height: 20, borderWidth: 2, borderRadius: radii.badge },
});
