import {
  DURATION_STEP_SECONDS,
  PLANNED_DURATION_MAX_SECONDS,
  PLANNED_DURATION_MIN_SECONDS,
  formatDurationLabel,
} from '@gym/core';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, hit, radii, space, stroke } from '../theme';

import { HoldButton } from './HoldButton';
import { PressableScale } from './PressableScale';
import { Bump } from './Stepper';
import { Text } from './Text';

/** Quick targets, in seconds (design/S7 DurationPicker). */
export const DURATION_PRESETS = [20, 30, 45, 60, 90, 120] as const;

function clamp(seconds: number): number {
  return Math.min(PLANNED_DURATION_MAX_SECONDS, Math.max(PLANNED_DURATION_MIN_SECONDS, seconds));
}

/** Keeps the latest value in a ref: holding a button fires several steps between renders. */
function useStepper(value: number, onChange: (seconds: number) => void) {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  return (delta: number) => {
    const next = clamp(latest.current + delta);
    if (next === latest.current) return false;
    latest.current = next;
    onChange(next);
    return true;
  };
}

interface DurationPickerProps {
  value: number;
  onChange: (seconds: number) => void;
}

/**
 * Target duration of a timed set (design/S7, like the RestPicker): m:ss at 76 pt between −5 s and
 * +5 s (hold to repeat), presets 0:20 … 2:00. Range 0:05 to 10:00.
 */
export function DurationPicker({ value, onChange }: DurationPickerProps) {
  const step = useStepper(value, onChange);
  const label = formatDurationLabel(value);
  return (
    <View style={styles.root}>
      <View style={styles.readoutRow}>
        <HoldButton
          accessibilityLabel={`Restar ${DURATION_STEP_SECONDS} segundos`}
          disabled={value <= PLANNED_DURATION_MIN_SECONDS}
          step={() => step(-DURATION_STEP_SECONDS)}
          style={[styles.stepBtn, styles.minus]}
        >
          <Text variant="stepLabel">−{DURATION_STEP_SECONDS} s</Text>
        </HoldButton>
        <View style={styles.readout} accessibilityLiveRegion="polite">
          <Bump trigger={value}>
            <Text variant="numHero" accessibilityLabel={`Objetivo ${label}`}>
              {label}
            </Text>
          </Bump>
        </View>
        <HoldButton
          accessibilityLabel={`Sumar ${DURATION_STEP_SECONDS} segundos`}
          disabled={value >= PLANNED_DURATION_MAX_SECONDS}
          step={() => step(DURATION_STEP_SECONDS)}
          style={[styles.stepBtn, styles.plus]}
        >
          <Text variant="stepLabel" color="accent">
            +{DURATION_STEP_SECONDS} s
          </Text>
        </HoldButton>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Duraciones frecuentes"
        style={styles.grid}
      >
        {DURATION_PRESETS.map((preset) => {
          const on = preset === value;
          return (
            <PressableScale
              key={preset}
              accessibilityRole="radio"
              accessibilityLabel={formatDurationLabel(preset)}
              accessibilityState={{ checked: on }}
              onPress={() => {
                if (preset !== value) onChange(preset);
              }}
              style={[styles.preset, on && styles.presetOn]}
            >
              <Text variant="unitPill" color={on ? 'onAccent' : 'textBody'}>
                {formatDurationLabel(preset)}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

interface DurationStepperProps {
  value: number;
  onChange: (seconds: number) => void;
  /** Spoken name of the set ("Serie 2"). */
  label: string;
}

/** Small ±5 s stepper of "Por serie" rows, showing m:ss. */
export function DurationStepper({ value, onChange, label }: DurationStepperProps) {
  const step = useStepper(value, onChange);
  return (
    <View style={styles.small}>
      <HoldButton
        accessibilityLabel={`${label}: restar ${DURATION_STEP_SECONDS} segundos`}
        disabled={value <= PLANNED_DURATION_MIN_SECONDS}
        step={() => step(-DURATION_STEP_SECONDS)}
        style={[styles.smallBtn, styles.minus]}
      >
        <Text variant="stepLabel">−</Text>
      </HoldButton>
      <Bump trigger={value}>
        <Text
          variant="numRead"
          style={styles.smallValue}
          accessibilityLabel={`${label}: ${formatDurationLabel(value)}`}
        >
          {formatDurationLabel(value)}
        </Text>
      </Bump>
      <HoldButton
        accessibilityLabel={`${label}: sumar ${DURATION_STEP_SECONDS} segundos`}
        disabled={value >= PLANNED_DURATION_MAX_SECONDS}
        step={() => step(DURATION_STEP_SECONDS)}
        style={[styles.smallBtn, styles.plus]}
      >
        <Text variant="stepLabel" color="accent">
          +
        </Text>
      </HoldButton>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  readoutRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepBtn: {
    width: 72,
    height: 60,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minus: { backgroundColor: colors.border },
  plus: { backgroundColor: colors.accentMuted },
  readout: { flex: 1, minHeight: 88, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  preset: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: hit.row,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  presetOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  small: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.sm,
  },
  smallBtn: {
    width: hit.min + space.sm,
    height: hit.min,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallValue: { minWidth: 56, textAlign: 'center' },
});
