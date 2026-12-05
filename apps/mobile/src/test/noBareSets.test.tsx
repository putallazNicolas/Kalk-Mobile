import { describe, expect, it } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import { expectNoBareSets } from './noBareSets';

describe('expectNoBareSets', () => {
  it('fails on a set written without its unit, in text and in labels', async () => {
    await render(<Text>10 × 11</Text>);
    expect(() => expectNoBareSets()).toThrow();
  });

  it('fails when the pieces of a nested text add up to a bare set', async () => {
    await render(
      <Text>
        {10}
        <Text>{' × '}</Text>
        {11}
      </Text>,
    );
    expect(() => expectNoBareSets()).toThrow();
  });

  it('fails on a spoken label', async () => {
    await render(<View accessibilityLabel="Serie 1, 10 × 11" />);
    expect(() => expectNoBareSets()).toThrow();
  });

  it('accepts sets with a unit and plan texts', async () => {
    await render(
      <View>
        <Text>10 kg × 11</Text>
        <Text>12 reps</Text>
        <Text testID="plan-text">3 × 8-12</Text>
      </View>,
    );
    expect(() => expectNoBareSets()).not.toThrow();
  });
});
