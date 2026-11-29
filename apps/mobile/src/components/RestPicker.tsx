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
}

/** Rest picker (design/P07d) with its own presets: m:ss readout, -15 s / +15 s and preset chips. */
export function RestPicker({ label, value, presets, onChange }: RestPickerProps) {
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
            {restLabel(value)}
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
              accessibilityLabel={`${label} ${restLabel(seconds)}`}
              accessibilityState={{ checked: on }}
              onPress={() => {
                if (seconds !== value) onChange(seconds);
              }}
              style={[styles.preset, on && styles.presetOn]}
            >
              <Text variant="unitPill" color={on ? 'onAccent' : 'textBody'}>
                {restLabel(seconds)}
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
  presetOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
});
