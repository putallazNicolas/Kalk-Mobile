import type { SyncSnapshot } from '@gym/core';

import { formatNumber, formatTime } from '../format';

/** What the small indicator of Hoy shows (design/A5, C-1a): nothing when everything is uploaded. */
export type IndicatorState =
  | { kind: 'pendiente'; count: number }
  | { kind: 'sinSeñal'; count: number }
  | { kind: 'error'; count: number };

/**
 * The indicator of Hoy: only with an account and something to say. Never during a workout
 * (`duringWorkout`: Entrenando does not mount it, and Hoy hides it while one is in progress).
 */
export function indicatorState(
  snapshot: Pick<SyncSnapshot, 'status' | 'pending' | 'hasAccount'>,
  duringWorkout = false,
): IndicatorState | null {
  if (duringWorkout || !snapshot.hasAccount) return null;
  switch (snapshot.status) {
    case 'pendiente':
      return { kind: 'pendiente', count: snapshot.pending };
    case 'sinSeñal':
      return { kind: 'sinSeñal', count: snapshot.pending };
    case 'error':
      return { kind: 'error', count: snapshot.pending };
    default:
      return null;
  }
}

export function changesText(count: number): string {
  return count === 1 ? '1 cambio' : `${formatNumber(count, 0)} cambios`;
}

/** "hoy, 13:42", "ayer, 13:42" or "12 oct, 13:42". */
export function formatLastBackup(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const time = formatTime(date);
  if (days <= 0) return `hoy, ${time}`;
  if (days === 1) return `ayer, ${time}`;
  const month = date.toLocaleDateString('es', { month: 'short' }).replace('.', '');
  return `${date.getDate()} ${month}, ${time}`;
}

export interface SyncSummary {
  /** "Todo subido", "3 cambios sin subir", "No pudimos subir 3 cambios". */
  title: string;
  /** The grey line under it. */
  detail: string;
  /** Icon: ok and waiting use the cloud, error the triangle. */
  tone: 'ok' | 'waiting' | 'error';
}

/** The sync row of Cuenta (design/A6 phones 0 to 2). */
export function syncSummary(
  snapshot: Pick<SyncSnapshot, 'status' | 'pending' | 'lastBackupAt'>,
  now: Date = new Date(),
): SyncSummary {
  switch (snapshot.status) {
    case 'error':
      return {
        title:
          snapshot.pending > 0
            ? `No pudimos subir ${changesText(snapshot.pending)}`
            : 'No pudimos sincronizar',
        detail: 'Siguen en este teléfono.',
        tone: 'error',
      };
    case 'sinSeñal':
      return {
        title: `${changesText(snapshot.pending)} sin subir`,
        detail: 'Sin señal. Suben solos cuando vuelva.',
        tone: 'waiting',
      };
    case 'pendiente':
      return {
        title: `${changesText(snapshot.pending)} sin subir`,
        detail: 'Se suben solos en un momento.',
        tone: 'waiting',
      };
    default:
      return {
        title: 'Todo subido',
        detail: snapshot.lastBackupAt
          ? `Último respaldo: ${formatLastBackup(snapshot.lastBackupAt, now)}`
          : 'Todavía no hay un respaldo completo.',
        tone: 'ok',
      };
  }
}

export interface SheetCopy {
  title: string;
  body: string;
  /** Primary button. */
  action: string;
}

/** The SyncSheet (design/A5 phone 3 for the error; the other two follow its tone). */
export function sheetCopy(snapshot: Pick<SyncSnapshot, 'status' | 'pending'>): SheetCopy {
  switch (snapshot.status) {
    case 'error':
      return {
        title:
          snapshot.pending > 0
            ? `No pudimos subir ${changesText(snapshot.pending)}`
            : 'No pudimos sincronizar',
        body: 'Siguen guardados en este teléfono: no se pierde nada. Lo volvemos a intentar solos cada vez que abrís la app.',
        action: 'Reintentar ahora',
      };
    case 'sinSeñal':
      return {
        title: 'Sin señal',
        body: `${changesText(snapshot.pending)} ${snapshot.pending === 1 ? 'espera' : 'esperan'} conexión. Siguen guardados en este teléfono y suben solos cuando vuelva.`,
        action: 'Sincronizar ahora',
      };
    default:
      return {
        title: `${changesText(snapshot.pending)} por subir`,
        body: 'Se están subiendo a tu cuenta. Siguen guardados en este teléfono: no se pierde nada.',
        action: 'Sincronizar ahora',
      };
  }
}
