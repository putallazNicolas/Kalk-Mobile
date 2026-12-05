import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SetRow } from '../components/SetRow';
import { repsNeedsSmallType } from '../lib/repsFit';
import { inputType } from '../theme';

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

async function repsFontSize(reps: string, placeholder?: string) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <SetRow
          index={1}
          kg=""
          reps={reps}
          repsPlaceholder={placeholder}
          completed={false}
          onChangeKg={jest.fn()}
          onChangeReps={jest.fn()}
          onToggleComplete={jest.fn()}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  const style = StyleSheet.flatten(screen.getByLabelText('Repeticiones, serie 1').props.style);
  return style.fontSize as number;
}

describe('reps field size', () => {
  it('plain numbers keep the big size; ranges and words use the small theme size', () => {
    expect(repsNeedsSmallType('8')).toBe(false);
    expect(repsNeedsSmallType('12')).toBe(false);
    expect(repsNeedsSmallType('100')).toBe(false);
    expect(repsNeedsSmallType('10-15')).toBe(true);
    expect(repsNeedsSmallType('8-12')).toBe(true);
    expect(repsNeedsSmallType('12–15')).toBe(true);
    expect(repsNeedsSmallType('AMRAP')).toBe(true);
    expect(repsNeedsSmallType('')).toBe(false);
  });

  it.each(['10-15', '8-12', '12-15', 'AMRAP'])('placeholder "%s" is 16 pt', async (ph) => {
    expect(await repsFontSize('', ph)).toBe(inputType.numMInputSmall.fontSize);
  });

  it.each([
    ['', '8'],
    ['', '10'],
    ['12', undefined],
  ])('value "%s" / placeholder "%s" keeps the big size', async (reps, ph) => {
    expect(await repsFontSize(reps, ph)).toBe(inputType.numMInput.fontSize);
  });

  it('a typed range is small too', async () => {
    expect(await repsFontSize('10-15')).toBe(inputType.numMInputSmall.fontSize);
  });
});
