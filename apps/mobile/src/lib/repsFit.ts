/**
 * Reps field size in Entrenando (SetRow 60 pt wide, GroupTable panel cell): a plain number up to
 * 4 digits keeps the big 25 pt size; anything with a range or a word ("10-15", "8-12", "AMRAP") goes
 * to the theme's 16 pt (`inputType.numMInputSmall`, S4) so it always fits inside the field with its
 * padding. `text` is what the field shows: the typed value, or the placeholder while it is empty.
 */
export function repsNeedsSmallType(text: string | undefined): boolean {
  if (!text) return false;
  return /\D/.test(text) || text.length > 4;
}
