/** First word of a display name; empty when there is none. */
export const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] ?? '';

/** Sidebar avatar letters: the name's initials, else the email's first letter, else «P» (Profe). */
export function avatarInitials(name: string, email: string): string {
  const fromName = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return fromName || email.trim().charAt(0).toUpperCase() || 'P';
}

/** Sidebar label: the name, else the email, else «Profe». */
export const displayLabel = (name: string, email: string): string =>
  name.trim() || email.trim() || 'Profe';
