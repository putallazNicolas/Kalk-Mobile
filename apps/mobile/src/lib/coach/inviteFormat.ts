import { formatInviteCode, inviteLinkCode, type CoachInvite } from '@gym/core';

const HOUR_MS = 3_600_000;

/** "Te invito…" message of the share sheet (design/S12 P2); the link goes below so it is tappable. */
export function inviteMessage(invite: Pick<CoachInvite, 'code' | 'url'>): string {
  return `Te invito a entrenar conmigo en Kalk. Tocá el link o poné el código ${invite.code}\n${invite.url}`;
}

/** "kalk.com.ar/i/KLK4829" from the invite's own url: never hard-coded. */
export function shortLink(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

/** "24 horas", "18 h", "45 min", or null once it is over. */
export function expiresIn(expiresAt: string, nowMs: number): string | null {
  const left = Date.parse(expiresAt) - nowMs;
  if (!(left > 0)) return null;
  const hours = Math.floor(left / HOUR_MS);
  if (left > 24 * HOUR_MS - 60_000) return '24 horas';
  if (left >= HOUR_MS) return `${hours} h`;
  return `${Math.max(1, Math.ceil(left / 60_000))} min`;
}

export type InviteView = 'pending' | 'accepted' | 'expired' | 'cancelled' | 'rejected';

/** A pending invite whose time ran out counts as expired even before the server says so. */
export function inviteView(invite: CoachInvite, nowMs: number): InviteView {
  if (invite.status === 'revoked') return 'cancelled';
  if (invite.status === 'pending')
    return Date.parse(invite.expiresAt) > nowMs ? 'pending' : 'expired';
  return invite.status;
}

export const INVITE_VIEW_LABEL: Record<InviteView, string> = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  expired: 'Vencida',
  cancelled: 'Cancelada',
  rejected: 'Rechazada',
};

export { formatInviteCode, inviteLinkCode };

/** The mask of CodeEntry: what the field shows for the characters typed so far ("KLK-48"). */
export function maskCode(chars: string): string {
  return chars.length === 0 ? '' : `KLK-${chars}`;
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const LENGTH = 4;

/** The code characters of whatever the field now holds: typed, pasted with or without prefix. */
export function codeChars(text: string): string {
  let raw = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.startsWith('KLK') && (text.toUpperCase().startsWith('KLK-') || raw.length > LENGTH)) {
    raw = raw.slice(3);
  }
  return [...raw]
    .filter((c) => ALPHABET.includes(c))
    .slice(0, LENGTH)
    .join('');
}

/** Initials for an avatar: first letters of the first two words. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

/** "hace 5 min", "hace 2 h", "14:05 del 9 dic": when stale data was fetched. */
export function fetchedLabel(fetchedAt: string, nowMs: number): string {
  const minutes = Math.max(0, Math.round((nowMs - Date.parse(fetchedAt)) / 60_000));
  if (minutes < 1) return 'recién';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.round(hours / 24)} d`;
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** "Desde octubre" (with the year when it is not this one): when a link began. */
export function sinceLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const month = MONTHS[d.getMonth()] ?? '';
  return d.getFullYear() === now.getFullYear()
    ? `Desde ${month}`
    : `Desde ${month} de ${d.getFullYear()}`;
}

/** "Lucía", "Lucía y Martín", "Ana, Luis y Eva": names as a Spanish list. */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1] ?? ''}`;
}
