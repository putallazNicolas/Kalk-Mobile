/** Separator the shortcut chips put between pieces of a note (design/N4). */
export const NOTE_SEPARATOR = ' · ';

/** Shortcuts of the fixed note: each writes "Asiento: " and so on. */
export const FIXED_NOTE_SHORTCUTS = [
  'Asiento: ',
  'Agarre: ',
  'Polea: ',
  'Barra: ',
  'Respaldo: ',
] as const;

/** Shortcuts of today's note (next PR). */
export const TODAY_NOTE_SHORTCUTS = ['Pesada', 'Liviana', 'Molestia', 'Buena técnica'] as const;

/** Adds a shortcut ("Asiento: ") to the draft; after existing text it goes behind " · ". */
export function appendShortcut(draft: string, shortcut: string): string {
  const needsSeparator = draft !== '' && !/·\s*$/.test(draft);
  return (needsSeparator ? draft + NOTE_SEPARATOR : draft) + shortcut;
}

/** What is stored: leading spaces and trailing spaces / separators cut; nothing left → null. */
export function cleanNote(draft: string): string | null {
  const t = draft.replace(/[\s·]+$/, '').replace(/^\s+/, '');
  return t === '' ? null : t;
}
