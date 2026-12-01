import { MAX_REST_SECONDS, REST_STEP_SECONDS } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { restLabel, restSpoken } from '../lib/planFormat';
import { colors, hit, radii, space, stroke } from '../theme';

import { HoldButton } from './HoldButton';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

interface RestPickerProps {
  /** "Entre ejercicios". */
  label: string;
  value: number;
  /** Preset seconds, one chip each. */
  presets: readonly number[];
  onChange: (seconds: number) => void;
  /** How 0 reads (default "Sin descanso"); the group sheet uses "0:00". */
  zeroLabel?: string;
  /** On a `surface` card: the chips go darker so they still read as buttons. */
  onCard?: boolean;
}

/** Rest picker (design/P07d) with its own presets: m:ss readout, -15 s / +15 s and preset chips. */
export function RestPicker({
  label,
  value,
  presets,
  onChange,
  zeroLabel,
  onCard = false,
}: RestPickerProps) {
  const show = (seconds: number) => (seconds === 0 && zeroLabel ? zeroLabel : restLabel(seconds));
  function step(delta: number) {
    const next = Math.min(MAX_REST_SECONDS, Math.max(0, value + delta));
    if (next === value) return false;
    onChange(next);
    return true;
  }
  return (
    <View style={styles.root}>
      <Text variant="label">{label}</Text>
      <View style={styles.readoutRow}>
        <HoldButton
          accessibilityLabel={`Restar 15 segundos, ${label}`}
          disabled={value <= 0}
          step={() => step(-REST_STEP_SECONDS)}
          style={[styles.stepBtn, styles.minus]}
        >
          <Text variant="stepLabel">−{REST_STEP_SECONDS} s</Text>
        </HoldButton>
        <View style={styles.readout} accessibilityLiveRegion="polite">
          <Text variant="numXL" accessibilityLabel={`${label}: ${restSpoken(value)}`}>
            {show(value)}
          </Text>
        </View>
        <HoldButton
          accessibilityLabel={`Sumar 15 segundos, ${label}`}
          disabled={value >= MAX_REST_SECONDS}
          step={() => step(REST_STEP_SECONDS)}
          style={[styles.stepBtn, styles.plus]}
        >
          <Text variant="stepLabel" color="accent">
            +{REST_STEP_SECONDS} s
          </Text>
        </HoldButton>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.presets}>
        {presets.map((seconds) => {
          const on = seconds === value;
          return (
            <PressableScale
              key={seconds}
              accessibilityRole="radio"
              accessibilityLabel={`${label} ${show(seconds)}`}
              accessibilityState={{ checked: on }}
              onPress={() => {
                if (seconds !== value) onChange(seconds);
              }}
              style={[styles.preset, onCard && styles.presetOnCard, on && styles.presetOn]}
            >
              <Text variant="unitPill" color={on ? 'onAccent' : 'textBody'}>
                {show(seconds)}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  readoutRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepBtn: {
    width: 72,
    height: hit.row,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minus: { backgroundColor: colors.border },
  plus: { backgroundColor: colors.accentMuted },
  readout: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  presets: { flexDirection: 'row', gap: space.sm },
  preset: {
    flex: 1,
    minHeight: hit.row,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  presetOnCard: { backgroundColor: colors.background },
  presetOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
});
