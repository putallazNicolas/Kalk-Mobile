/** "Lucía Fernández" -> "LF"; one word -> its first letter; blank -> "?". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1] ?? '') : '';
  return `${first.charAt(0)}${last.charAt(0)}`.toLocaleUpperCase('es');
}

/** "Lucía Fernández" -> "Lucía" (the voice of "Solo Lucía", "DE LUCÍA", "Lucía: 3 × 5"). */
export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}
