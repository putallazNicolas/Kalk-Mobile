import type { MergeFixedNotes } from './contracts';

const lines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

/**
 * v7: merges old Armar día notes into an exercise's fixed note (see MergeFixedNotes). Texts are
 * trimmed and added as they are, one per line, in the given order; a text equal to the whole note
 * or to one of its lines (including one added a moment ago) is skipped.
 */
export const mergeFixedNotes: MergeFixedNotes = (current, plannedNotes) => {
  const base = current?.trim() ?? '';
  let note = base;
  const known = new Set<string>(lines(base));
  for (const raw of plannedNotes) {
    const text = raw.trim();
    if (text === '' || text === note || known.has(text)) continue;
    note = note === '' ? text : `${note}\n${text}`;
    known.add(text);
    for (const line of lines(text)) known.add(line);
  }
  return note === '' ? undefined : note;
};
