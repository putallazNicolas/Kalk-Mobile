/** Design tokens: fonts and type scale (design/S3). One family per weight; never fontWeight. */
export const fonts = {
  display: 'BarlowCondensed_800ExtraBold',
  displayBold: 'BarlowCondensed_700Bold',
  displayMedium: 'BarlowCondensed_500Medium',
  bodyRegular: 'Barlow_400Regular',
  bodyItalic: 'Barlow_400Regular_Italic',
  body: 'Barlow_500Medium',
  bodySemi: 'Barlow_600SemiBold',
  bodyBold: 'Barlow_700Bold',
  bodyHeavy: 'Barlow_800ExtraBold',
} as const;

const tnum = { fontVariant: ['tabular-nums' as const] };
const upper = { textTransform: 'uppercase' as const };

export const type = {
  displayXL: { fontFamily: fonts.display, fontSize: 46, lineHeight: 42, ...upper },
  displayL: { fontFamily: fonts.display, fontSize: 38, lineHeight: 36, ...upper },
  displayM: { fontFamily: fonts.displayBold, fontSize: 27, lineHeight: 28, ...upper },
  displayS: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 24, ...upper },
  /** Editable screen title (design/P06c), 28. */
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, ...upper },
  numXL: { fontFamily: fonts.displayBold, fontSize: 40, lineHeight: 40, ...tnum },
  numL: { fontFamily: fonts.displayBold, fontSize: 32, lineHeight: 32, ...tnum },
  /** numL in capitals for words in a numeric readout ("Sin descanso"). */
  numLCaps: { fontFamily: fonts.displayBold, fontSize: 32, lineHeight: 32, ...upper },
  numM: { fontFamily: fonts.displayBold, fontSize: 25, lineHeight: 28, ...tnum },
  /** Row values (history best set), 22. */
  numRow: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 24, ...tnum },
  /** Chart readout values, 20. */
  numRead: { fontFamily: fonts.displayBold, fontSize: 20, lineHeight: 22, ...tnum },
  /** Small numbers: deltas, bar values, counts, 14. */
  numXS: { fontFamily: fonts.displayBold, fontSize: 14, lineHeight: 16, ...tnum },
  /** Chart axis labels (Y and week dates), 12. */
  numAxis: { fontFamily: fonts.displayMedium, fontSize: 12, lineHeight: 14, ...tnum },
  /** Unit next to the numbers of a GroupTable cell ("20kg×11"): small, the figures keep 17. */
  cellUnit: { fontFamily: fonts.bodySemi, fontSize: 11, lineHeight: 20 },
  numS: { fontFamily: fonts.displayMedium, fontSize: 17, lineHeight: 20, ...tnum },
  /** "Kalk" next to the version in "Acerca de Kalk" (design/L4). */
  aboutName: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 20 },
  /** The version next to it: "1.0.0 (12)". */
  aboutVersion: { fontFamily: fonts.displayMedium, fontSize: 15, lineHeight: 20, ...tnum },
  /** Exercise name inside a selector card, 24. */
  displayName: { fontFamily: fonts.displayBold, fontSize: 24, lineHeight: 26, ...upper },
  /** kg / lb segmented pill labels, 22. */
  unitPill: { fontFamily: fonts.display, fontSize: 22, lineHeight: 24, ...tnum },
  /** Set stopwatch of a running timed set (TimeSetRow, S7 §2), 44. */
  numStopwatch: { fontFamily: fonts.display, fontSize: 44, lineHeight: 46, ...tnum },
  /** Rest readout of the RestPicker (design/P07d), 76. */
  numHero: { fontFamily: fonts.display, fontSize: 76, lineHeight: 70, ...tnum },
  /** Planned-exercise summary in the closed row ("4 × 8-10"), 26. */
  numSummary: { fontFamily: fonts.display, fontSize: 26, lineHeight: 28, ...tnum },
  /** Set number in a PlannedSetRow, 24. */
  numSet: { fontFamily: fonts.display, fontSize: 24, lineHeight: 26, ...tnum },
  /** Preset chip figures (reps presets), 19. */
  chipNum: { fontFamily: fonts.displayBold, fontSize: 19, lineHeight: 22, ...tnum },
  /** "-15 s" / "+15 s" buttons and the small AMRAP-sized reps, 20. */
  stepLabel: { fontFamily: fonts.display, fontSize: 20, lineHeight: 22, ...tnum },
  /** Long preset ("Sin descanso") in the rest grid, 17. */
  presetSmall: { fontFamily: fonts.display, fontSize: 17, lineHeight: 20, ...upper },
  /** Non-numeric reps inside a PlannedSetRow ("8-10", "AMRAP"), 18. */
  repsText: { fontFamily: fonts.display, fontSize: 18, lineHeight: 22, ...tnum },
  /** Row title of a planned exercise, 20. */
  rowName: { fontFamily: fonts.displayBold, fontSize: 20, lineHeight: 22, ...upper },
  /** Sheet title (design/P07c), 27 ExtraBold. */
  sheetTitle: { fontFamily: fonts.display, fontSize: 27, lineHeight: 28, ...upper },
  /** Group letter and number (A1, B2) in a GroupBadge, 16. */
  groupBadge: { fontFamily: fonts.display, fontSize: 16, lineHeight: 18, ...tnum },
  /** "POR SERIE" tag, 11. */
  tag: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.1,
    ...upper,
  },
  /** "PROPIO" tag of custom exercises (design/P08c), 10. */
  tagSmall: {
    fontFamily: fonts.bodyHeavy,
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 1,
    ...upper,
  },
  /** AccessoryChip label (design/S9, AC2): Barlow 700, 13.5. */
  chip: { fontFamily: fonts.bodyBold, fontSize: 13.5, lineHeight: 17 },
  /** AccessoryMark under ANTERIOR ("STRAPS · CINTURÓN"): 9.5 caps, 0.08 em tracking. */
  accessoryMark: {
    fontFamily: fonts.bodyBold,
    fontSize: 9.5,
    lineHeight: 12,
    letterSpacing: 0.76,
    ...upper,
  },
  /** Labels of the compact segmented control, 14. */
  segmentM: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 18 },
  numD: { fontFamily: fonts.display, fontSize: 28, lineHeight: 28, ...tnum },
  numMd: { fontFamily: fonts.displayBold, fontSize: 20, lineHeight: 22, ...tnum },
  badge: { fontFamily: fonts.display, fontSize: 13, lineHeight: 16, ...tnum },
  /** Day name on the Hoy card while another workout is in progress (design/L5): 30/28. */
  dayNameS: { fontFamily: fonts.display, fontSize: 30, lineHeight: 28, ...upper },
  /** The record in the Hoy headline ("140 × 5"), Barlow Condensed 16 (design/L5). */
  prNum: { fontFamily: fonts.displayBold, fontSize: 16, lineHeight: 20, ...tnum },
  /** The "x/N" of the weekly meter on Hoy (design/P01, L5). */
  meterNum: { fontFamily: fonts.displayBold, fontSize: 15, lineHeight: 18, ...tnum },
  /** Welcome screen title of the account flow (design/A1), 52. */
  authTitle: { fontFamily: fonts.display, fontSize: 52, lineHeight: 49.4, ...upper },
  /** Title of "Cuenta borrada" (design/A6), 46. */
  authTitleS: { fontFamily: fonts.display, fontSize: 46, lineHeight: 43.7, ...upper },
  /** The word to type in Borrar cuenta (design/A6), 17 / 700 spaced. */
  authConfirmWord: { fontFamily: fonts.displayBold, fontSize: 17, letterSpacing: 1.36 },
  /** Welcome screen paragraph (design/A1), 17. */
  authLead: { fontFamily: fonts.bodyRegular, fontSize: 17, lineHeight: 24.65 },
  /** Android top bar title (design/A6 Android): 20 / 600. */
  appBarTitle: { fontFamily: fonts.bodySemi, fontSize: 20, lineHeight: 24 },
  /** Count next to the sync indicator of Hoy (design/A5), 12 / 700. */
  syncCount: { fontFamily: fonts.bodyBold, fontSize: 12, lineHeight: 16 },
  /** Row title and subtitle of Cuenta (design/A6): 16 / 600 and 13 / 400. */
  accountRowTitle: { fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 19 },
  accountRowDetail: { fontFamily: fonts.bodyRegular, fontSize: 13, lineHeight: 16 },
  /** Paragraph under the title of the email, code and privacy screens (design/A2, A3, A9), 15. */
  authBody: { fontFamily: fonts.bodyRegular, fontSize: 15, lineHeight: 21.75 },
  /** The email inside that paragraph. */
  authBodyBold: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 21.75 },
  /** AuthButton label (design/S11), 17 ExtraBold. */
  authButton: { fontFamily: fonts.bodyHeavy, fontSize: 17, lineHeight: 20 },
  /** Underlined text button under the AuthButton ("Entrenar ahora…"), 16. */
  authLink: { fontFamily: fonts.bodyBold, fontSize: 16, lineHeight: 20 },
  /** Smaller underlined text button ("Entrenar sin cuenta · te quedan 3"), 15. */
  authLinkS: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20 },
  /** Error, status and notice lines of the account flow, 14. */
  authNote: { fontFamily: fonts.bodyRegular, fontSize: 14, lineHeight: 19.6 },
  /** Bold lead of a notice ("Sin señal: entrenás igual."), 14 Bold. */
  authNoteBold: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 19.6 },
  /** "Reintentar" inside a notice, 14 ExtraBold. */
  authNoteAction: { fontFamily: fonts.bodyHeavy, fontSize: 14, lineHeight: 17 },
  /** The big count of A4 ("88"), Barlow Condensed 64 ExtraBold. */
  transferNum: { fontFamily: fonts.display, fontSize: 64, lineHeight: 57.6, ...tnum },
  /** "de 142 entrenos" next to it, 24 Bold. */
  transferOf: { fontFamily: fonts.displayBold, fontSize: 24, lineHeight: 28, ...tnum },
  /** "88 de 142" at the end of a row of A4, 18 Bold. */
  transferValue: { fontFamily: fonts.displayBold, fontSize: 18, lineHeight: 22, ...tnum },
  /** Row label of A4, 15 SemiBold. */
  authRowTitleSemi: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20 },
  /** Title of the AccountGate (design/A7), 46. */
  gateTitle: { fontFamily: fonts.display, fontSize: 46, lineHeight: 43.7, ...upper },
  /** The "2" in "te quedan 2 de 3 entrenos" (design/A7), Barlow Condensed 17 Bold. */
  marginNum: { fontFamily: fonts.displayBold, fontSize: 17, lineHeight: 20, ...tnum },
  /** "Crear cuenta" of the margin line and box (design/A7), 15 ExtraBold. */
  marginButton: { fontFamily: fonts.bodyHeavy, fontSize: 15, lineHeight: 18 },
  /** Fine print of the account flow ("Al seguir aceptás…"), 12.5. */
  authHint: { fontFamily: fonts.bodyRegular, fontSize: 12.5, lineHeight: 18.125 },
  /** "Reenviar en 0:42" / "Reenviar código" (ResendTimer), 15 Bold. */
  authResend: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 18 },
  /** "Pegar" button of the CodeInput, 14 Bold. */
  authSmallButton: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 18 },
  /** Row title of the privacy screen, 15 Bold. */
  authRowTitle: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 18 },
  /** Invite code of the InviteScreen card (design/S12), Barlow Condensed 800 52 / 0.12 em. */
  inviteCode: { fontFamily: fonts.display, fontSize: 52, lineHeight: 52, letterSpacing: 6.24 },
  /** Student name of the StudentProfile header (design/S12 P5), 34. */
  studentName: { fontFamily: fonts.display, fontSize: 34, lineHeight: 34, ...upper },
  /** Done value of a set in the WorkoutDiff (design/S12 P5), 21. */
  diffSet: { fontFamily: fonts.displayBold, fontSize: 21, lineHeight: 24, ...tnum },
  /** Pill text of the StatusPill (design/S12), 12 / 700. */
  pill: { fontFamily: fonts.bodyBold, fontSize: 12, lineHeight: 16 },
  /** Panel web (design/S13, W1): brand headline, 92. */
  panelHero: { fontFamily: fonts.display, fontSize: 92, lineHeight: 87.4, ...upper },
  /** Same headline between 1024 and 1279 (design: 68), so it stays on two lines. */
  panelHeroCompact: { fontFamily: fonts.display, fontSize: 68, lineHeight: 64.6, ...upper },
  /** Title of an empty state of the panel (design/W5), 36; 30 inside a card. */
  panelEmptyTitle: { fontFamily: fonts.display, fontSize: 36, lineHeight: 34, ...upper },
  panelEmptyTitleSmall: { fontFamily: fonts.display, fontSize: 30, lineHeight: 28.5, ...upper },
  /** Window title of the panel («Tu sesión venció»), 32. */
  panelDialogTitle: { fontFamily: fonts.display, fontSize: 32, lineHeight: 30.4, ...upper },
  /** Panel student screen headline (W-1a), 44. */
  panelStudentTitle: { fontFamily: fonts.display, fontSize: 44, lineHeight: 42, ...upper },
  /** Exercise name in the panel's workout detail (design/W3), 18. */
  panelExercise: { fontFamily: fonts.displayBold, fontSize: 18, lineHeight: 22, ...upper },
  /** Panel login form title, 40. */
  panelTitle: { fontFamily: fonts.display, fontSize: 40, lineHeight: 38, ...upper },
  /** Panel brand paragraph, 19. */
  panelLead: { fontFamily: fonts.bodyRegular, fontSize: 19, lineHeight: 28.5 },
  /** Small eyebrow of the panel: 12 Bold, 0.14 em. */
  panelEyebrow: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.68,
    ...upper,
  },
  /** «PROFES» next to the wordmark: 11 ExtraBold, 0.14 em. */
  panelTag: { fontFamily: fonts.bodyHeavy, fontSize: 11, lineHeight: 14, letterSpacing: 1.54 },
  /** Counters of the sidebar, 15. */
  panelCount: { fontFamily: fonts.displayMedium, fontSize: 15, lineHeight: 18, ...tnum },
  /** Name of the coach in the sidebar, 14 Bold. */
  panelUser: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 18 },
  /** Page title of the panel (design/W2), 44. */
  panelPageTitle: { fontFamily: fonts.display, fontSize: 44, lineHeight: 42, ...upper },
  /** Column headers and stat labels of the panel tables, 11 Bold, 0.12 em. */
  panelColumn: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.32,
    ...upper,
  },
  /** Filter chips of the panel, 14 Bold. */
  panelChip: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 18 },
  /** Cells of the panel tables, 14. */
  panelCell: { fontFamily: fonts.bodyRegular, fontSize: 14, lineHeight: 18 },
  /** Name in a table row, 15 SemiBold. */
  panelName: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20 },
  /** Keyboard key hint («Enter»), 13 Bold. */
  panelKey: { fontFamily: fonts.displayBold, fontSize: 13, lineHeight: 16 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.bodyBold, fontSize: 16, lineHeight: 22 },
  /** Rows of a checklist sheet (ExerciseAccessorySheet), 16 semibold. */
  bodySemiStrong: { fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 22 },
  bodyM: { fontFamily: fonts.body, fontSize: 15, lineHeight: 20 },
  bodyMSemi: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20 },
  bodyS: { fontFamily: fonts.bodyRegular, fontSize: 14, lineHeight: 20 },
  /** Today's note under a result (design/N3): italic 13 in the Resumen table and the history. */
  noteInline: { fontFamily: fonts.bodyItalic, fontSize: 13, lineHeight: 18 },
  /** Today's note in the workout detail box (design/N3): italic 14. */
  noteBox: { fontFamily: fonts.bodyItalic, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.bodyRegular, fontSize: 13, lineHeight: 18 },
  /** "Deslizá…" hints (design/S9 SwipeHint): 12.5 under the sets, 12 next to a section title. */
  hint: { fontFamily: fonts.bodyRegular, fontSize: 12.5, lineHeight: 17 },
  hintCompact: { fontFamily: fonts.bodyRegular, fontSize: 12, lineHeight: 16 },
  label: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.5,
    ...upper,
  },
  /** Reason line of the rest bar ("DESCANSO · ENTRE VUELTAS"): label with tighter tracking so it fits one line. */
  restReason: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.6,
    ...upper,
  },
  button: { fontFamily: fonts.bodyHeavy, fontSize: 18, lineHeight: 22 },
  buttonM: { fontFamily: fonts.bodyHeavy, fontSize: 16, lineHeight: 20 },
  buttonS: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20 },
  /** Range segmented control labels (1M, 3M…), 13. */
  segment: { fontFamily: fonts.bodyBold, fontSize: 13, lineHeight: 16 },
  /** SVG month labels on the chart X axis, 11. */
  axisX: { fontFamily: fonts.bodySemi, fontSize: 11, lineHeight: 14 },
  tab: { fontFamily: fonts.bodyBold, fontSize: 11, lineHeight: 14 },
} as const;

/**
 * TextInput variants: same font and size as the display/body tokens but NO lineHeight and NO
 * textTransform.
 * - lineHeight: on iOS a single-line TextInput with lineHeight < fontSize (or tight, while
 *   editing) clips glyphs that rise above the line box (accents on capitals). Pair with
 *   `inputHeight`.
 * - textTransform: on iOS it rewrites the real value reported by onChangeText and leaves the
 *   last keystroke untransformed ("HELLO WORLd"). Uppercase is presentation only: apply it on
 *   the display Text, never on an input. Enforced by `inputType.test.ts`.
 */
type InputStyle<T> = Omit<T, 'lineHeight' | 'textTransform'>;
function toInput<T extends { lineHeight?: number; textTransform?: string }>(t: T): InputStyle<T> {
  const { lineHeight: _lh, textTransform: _tt, ...rest } = t;
  return rest;
}
const displayLInput = toInput(type.displayL);
const titleInput = toInput(type.title);
const numMInput = toInput(type.numM);
/** Non-numeric reps placeholder ("AMRAP") in the Entrenando set row: 16 so it fits the cell. */
const numMInputSmall = { ...numMInput, fontSize: 16 };
const bodyInput = toInput(type.body);
/** Multiline field of the NoteComposer (design/S10), 17. */
const noteInput = { fontFamily: fonts.body, fontSize: 17 };
const bodySInput = toInput(type.bodyS);
/** Text of the EmailField (design/S11 A2): Barlow SemiBold 17. */
const emailInput = { fontFamily: fonts.bodySemi, fontSize: 17 };
/** Reps inputs of the edit sheet (44 for "same", 26 / 18 inside a per-set row). */
const repsBigInput = { fontFamily: fonts.display, fontSize: 44, ...tnum };
const repsSetInput = { fontFamily: fonts.display, fontSize: 26, ...tnum };
const repsSetTextInput = { fontFamily: fonts.display, fontSize: 18, ...tnum };
export const inputType = {
  displayLInput,
  titleInput,
  numMInput,
  numMInputSmall,
  bodyInput,
  noteInput,
  bodySInput,
  emailInput,
  repsBigInput,
  repsSetInput,
  repsSetTextInput,
} as const;

/** Explicit input heights that fit the glyphs (about fontSize x 1.3). */
export const inputHeight = {
  displayL: 50,
  title: 38,
  numM: 34,
  body: 24,
  bodyS: 20,
  repsBig: 58,
  repsSet: 36,
} as const;

export type TypeToken = keyof typeof type;
