import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors, type ColorToken } from '../../theme';

/**
 * Stroke icons built from the design's SVG paths (24x24 viewBox, round caps and joins).
 * The check uses a thicker stroke, per design/S1.
 */
const ICONS = {
  today: (
    <>
      <Rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <Path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  routines: (
    <>
      <Path d="M9 6h11M9 12h11M9 18h11" />
      <Path d="M4 6h1M4 12h1M4 18h1" />
    </>
  ),
  progress: (
    <>
      <Path d="M3 20h18" />
      <Path d="M4 16l5-5 4 3 7-8" />
    </>
  ),
  profile: (
    <>
      <Circle cx="12" cy="8" r="4" />
      <Path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>
  ),
  students: (
    <>
      <Circle cx="9" cy="8" r="3.5" />
      <Path d="M2.5 20c1-3.6 3.5-5.5 6.5-5.5s5.5 1.9 6.5 5.5" />
      <Path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.7c2 .6 3.4 2.4 4 5.3" />
    </>
  ),
  play: <Path d="M7 4.5v15l13-7.5z" />,
  stop: <Path d="M7 7h10v10H7z" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  add: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  chevron: <Path d="M9 6l6 6-6 6" />,
  chevronLeft: <Path d="M15 6l-6 6 6 6" />,
  upload: (
    <>
      <Path d="M12 15V3M7 8l5-5 5 5" />
      <Path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
    </>
  ),
  download: (
    <>
      <Path d="M12 3v12M7 10l5 5 5-5" />
      <Path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
    </>
  ),
  chevronDown: <Path d="M6 9l6 6 6-6" />,
  up: <Path d="M12 19V5M6 11l6-6 6 6" />,
  down: <Path d="M12 5v14M6 13l6 6 6-6" />,
  more: (
    <>
      <Circle cx="5" cy="12" r="1" />
      <Circle cx="12" cy="12" r="1" />
      <Circle cx="19" cy="12" r="1" />
    </>
  ),
  trash: <Path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  search: (
    <>
      <Circle cx="11" cy="11" r="7" />
      <Path d="M20 20l-3.5-3.5" />
    </>
  ),
  phone: (
    <>
      <Rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <Path d="M11 18.5h2" />
    </>
  ),
  warning: (
    <>
      <Path d="M12 3.5l9.5 16.5h-19z" />
      <Path d="M12 10v4.5M12 17.2v.3" />
    </>
  ),
  radio: (
    <>
      <Circle cx="12" cy="12" r="8" />
      <Circle cx="12" cy="12" r="3" />
    </>
  ),
  copy: (
    <>
      <Rect x="8" y="8" width="12" height="12" rx="2" />
      <Path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
    </>
  ),
  archive: (
    <>
      <Rect x="3" y="4" width="18" height="5" rx="1" />
      <Path d="M5 9v10h14V9M10 13h4" />
    </>
  ),
  link: (
    <>
      <Path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <Path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  clock: (
    <>
      <Circle cx="12" cy="13" r="8" />
      <Path d="M12 9v4l2.5 2M10 2h4" />
    </>
  ),
  info: (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 8v5M12 16.5v.5" />
    </>
  ),
  pencil: <Path d="M4 20h4L19 9l-4-4L4 16z" />,
  /** Speech balloon: today's note (design/S10). */
  note: <Path d="M4.5 5.5h15v10h-9l-4.5 4v-4h-1.5z" />,
  /** Clock going back: "La última vez" (design/S10 LastTimeNote). */
  history: (
    <>
      <Path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <Path d="M4 4.5v3.5h3.5" />
      <Path d="M12 8v4l2.5 2" />
    </>
  ),
  pin: <Path d="M9 3.5h6l-1 6.5 3.5 3.5h-11L10 10zM12 13.5V21" />,
  reorder: (
    <>
      <Path d="M8 6h12M8 12h12M8 18h12" />
      <Path d="M3 9l1.5-3L6 9M3 15l1.5 3L6 15" />
    </>
  ),
  replace: <Path d="M4 8h14l-3-3M20 16H6l3 3" />,
  tag: (
    <>
      <Path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8.5 8.5-9 9z" />
      <Circle cx="8.5" cy="8.5" r="1.2" />
    </>
  ),
  swipeLeft: (
    <>
      <Rect x="9" y="6" width="12.5" height="12" rx="2.5" />
      <Path d="M2 12h9" />
      <Path d="M5.5 8.5L2 12l3.5 3.5" />
    </>
  ),
  /** Envelope: the email field and button of the account flow (design/A1, A2). */
  mail: (
    <>
      <Rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <Path d="M4 7l8 6 8-6" />
    </>
  ),
  /** Cloud with a slash: no signal (design/A2, A3). */
  cloudOff: (
    <>
      <Path d="M7 18h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.2 4.4 4.4 0 0 0 7 18z" />
      <Path d="M4 4l16 16" />
    </>
  ),
  /** Plain cloud: a workout that is only in the account (design/A4 phone 4, S11). */
  cloud: <Path d="M7 18h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.2 4.4 4.4 0 0 0 7 18z" />,
  /** Cloud with an up arrow: "Pasando tus datos" (design/A4). */
  cloudUp: (
    <>
      <Path d="M7 18h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.2 4.4 4.4 0 0 0 7 18z" />
      <Path d="M12 15.5v-5M9.8 12.6 12 10.4l2.2 2.2" />
    </>
  ),
  /** Arrow into a tray: "Bajando tu cuenta" (design/A4 phone 3). */
  trayDown: <Path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />,
  /** Triangle with an exclamation mark: inline error of the account flow (design/A2, A3). */
  alert: (
    <>
      <Path d="M12 4 21 19.5H3z" />
      <Path d="M12 10v4.2M12 17v.01" />
    </>
  ),
  /** Padlock: the BORRAR field (design/A6). */
  lock: (
    <>
      <Rect x="5" y="11" width="14" height="9" rx="2.5" />
      <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  /** Shield: "Cuenta borrada" (design/A6). */
  shield: <Path d="M12 3.5 19 6v5.5c0 4.2-3 7.5-7 9-4-1.5-7-4.8-7-9V6z" />,
  /** Arrow out of a box: opens the browser (design/A9). */
  external: (
    <Path d="M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H10" />
  ),
  /** Android back arrow (design/A2, A3 Android). */
  arrowLeft: <Path d="M19 12H5M11 6l-6 6 6 6" />,
  empty: (
    <>
      <Path d="M3 13l2.5-7.5h13L21 13" />
      <Path d="M3 13v6.5h18V13h-5.5l-1 2.5h-5L8.5 13z" />
    </>
  ),
} as const;

export type IconName = keyof typeof ICONS;

const DEFAULT_STROKE = 2;
const THICK_STROKE = 3;

interface IconProps {
  name: IconName;
  size?: number;
  /** A theme color token. */
  color?: ColorToken;
  strokeWidth?: number;
}

export function Icon({ name, size = 24, color = 'textPrimary', strokeWidth }: IconProps) {
  const sw = strokeWidth ?? (name === 'check' ? THICK_STROKE : DEFAULT_STROKE);
  const tint = colors[color];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' || name === 'stop' ? tint : 'none'}
      stroke={tint}
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {ICONS[name]}
    </Svg>
  );
}
