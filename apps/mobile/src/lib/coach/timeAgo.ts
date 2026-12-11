import { formatDayMonth } from '../routineFormat';

/** «hace 20 min», «hace 3 h», «ayer», «hace 3 días», then the date: how long ago a comment was written. */
export function timeAgo(iso: string, nowMs: number): string {
  const minutes = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'recién';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ayer';
  if (days < 7) return `hace ${days} días`;
  return formatDayMonth(iso);
}
