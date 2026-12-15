import { encode } from 'uqr';
import { useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';

import { colors } from '../../theme';

/** One path for all the dark modules: `M x y h1 v1 h-1 z` per module. */
export function qrPath(matrix: readonly (readonly boolean[])[]): string {
  let d = '';
  matrix.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) d += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return d;
}

/**
 * QR of `value` drawn with react-native-svg (pure JS, runs in Expo Go). Dark modules on the page's own
 * background: the quiet zone is the padding of whoever draws it.
 */
export function QrCode({ value, size, label }: { value: string; size: number; label: string }) {
  const matrix = useMemo(() => encode(value, { border: 0, ecc: 'M' }).data, [value]);
  const side = matrix.length;
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${side} ${side}`}
      accessibilityLabel={label}
      accessibilityRole="image"
    >
      <Path d={qrPath(matrix)} fill={colors.background} />
    </Svg>
  );
}
