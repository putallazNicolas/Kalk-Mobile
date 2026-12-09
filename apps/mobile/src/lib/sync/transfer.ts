import { BOOTSTRAP_FULL_WORKOUTS, type SyncSnapshot } from '@gym/core';

/**
 * A4 "Pasando tus datos" / "Bajando tu cuenta" / "Listo" (design/A4): what the screen draws, as a
 * function of the sync snapshot. Pure, so every state of the artboard is a test.
 */

export type TransferSnapshot = Pick<
  SyncSnapshot,
  'hasAccount' | 'status' | 'firstUpload' | 'bootstrap' | 'merged'
>;

export interface TransferInput {
  snapshot: TransferSnapshot;
  /** What the phone's network says (the snapshot's `sinSeñal` only shows with something pending). */
  online: boolean;
  /** A4 was reopened after closing the app mid-transfer (design/A4 phone 2). */
  reopened: boolean;
  /** The most workouts seen in this transfer (total of the upload or of the account). */
  seenTotal: number;
  /** Routines on this phone, for «Rutinas · N de N» while uploading; 0 hides the count. */
  routines?: number;
}

export type RowState = 'done' | 'active' | 'pending';

export interface TransferRow {
  label: string;
  state: RowState;
  /** «88 de 142», «142 entrenos», … */
  value?: string;
  /** A trailing check instead of a number (the "Notas" row of the final screen). */
  check?: boolean;
}

export type TransferView =
  /** Logged in, the engine has not stored the login yet (a blink): nothing to draw. */
  | { phase: 'waiting' }
  /** The sync ended and there was nothing to move: straight to Hoy. */
  | { phase: 'nothing' }
  | {
      phase: 'progress';
      kind: 'upload' | 'download';
      title: string;
      lead: string;
      /** The big number and its "de N entrenos"; undefined when there are no workouts to count. */
      counter?: { current: number; total: number };
      /** 0 to 1. */
      progress: number;
      /** No signal, or the server failing: yellow and still. */
      paused: boolean;
      notice?: string;
      rows: TransferRow[];
    }
  | {
      phase: 'done';
      title: string;
      lead: string;
      merged: boolean;
      rows: TransferRow[];
      /** Fine print under the list (only when the two were joined). */
      note?: string;
    };

export const OFFLINE_NOTICE =
  'Sin señal. Seguimos cuando vuelva: todo sigue guardado en el teléfono.';
export const FAILED_NOTICE =
  'Algo falló. Probamos de nuevo solos: todo sigue guardado en el teléfono.';
export const REOPENED_LEAD =
  'Cerraste la app a la mitad: seguimos desde donde quedó. No se repite ni se pierde nada.';

/** True while the first upload or the first download is not over. */
export function transferInProgress(snapshot: TransferSnapshot): boolean {
  return (
    snapshot.hasAccount && (snapshot.firstUpload !== undefined || snapshot.bootstrap !== undefined)
  );
}

function plural(n: number): string {
  return n === 1 ? 'entreno' : 'entrenos';
}

function ratio(current: number, total: number): number {
  return total <= 0 ? 0 : Math.max(0, Math.min(1, current / total));
}

export function transferView(input: TransferInput): TransferView {
  const { snapshot, online, reopened, seenTotal, routines = 0 } = input;
  if (!snapshot.hasAccount) return { phase: 'waiting' };

  const paused = !online || snapshot.status === 'sinSeñal' || snapshot.status === 'error';
  const notice = !paused
    ? undefined
    : snapshot.status === 'error' && online
      ? FAILED_NOTICE
      : OFFLINE_NOTICE;
  const routineValue = routines > 0 ? `${routines} de ${routines}` : undefined;

  if (snapshot.bootstrap) {
    const { received, total } = snapshot.bootstrap;
    const full = Math.min(total, BOOTSTRAP_FULL_WORKOUTS);
    const fullDone = Math.min(received, full);
    return {
      phase: 'progress',
      kind: 'download',
      title: 'Bajando tu cuenta',
      lead: reopened
        ? REOPENED_LEAD
        : `Entraste en un teléfono nuevo. Bajamos tus rutinas, tus últimos ${BOOTSTRAP_FULL_WORKOUTS} entrenos y tus récords. Los anteriores quedan en tu cuenta y se abren con señal.`,
      ...(total > 0 ? { counter: { current: received, total } } : {}),
      progress: ratio(received, total),
      paused,
      ...(notice ? { notice } : {}),
      rows: [
        { label: 'Rutinas', state: 'done' },
        {
          label: 'Récords y mejores series',
          state: received >= total ? 'done' : 'active',
          value: `${total} ${plural(total)}`,
        },
        {
          label: 'Últimos entrenos completos',
          state: fullDone >= full ? 'done' : 'active',
          value: `${fullDone} de ${full}`,
        },
        { label: 'Notas, accesorios y ajustes', state: 'pending' },
      ],
    };
  }

  if (snapshot.firstUpload) {
    const { sent, total } = snapshot.firstUpload;
    return {
      phase: 'progress',
      kind: 'upload',
      title: 'Pasando tus datos',
      lead: reopened ? REOPENED_LEAD : 'Lo que hay en este teléfono sube a tu cuenta.',
      ...(total > 0 ? { counter: { current: sent, total } } : {}),
      progress: ratio(sent, total),
      paused,
      ...(notice ? { notice } : {}),
      rows: [
        { label: 'Rutinas', state: 'done', ...(routineValue ? { value: routineValue } : {}) },
        {
          label: 'Entrenos',
          state: total > 0 && sent >= total ? 'done' : 'active',
          ...(total > 0 ? { value: `${sent} de ${total}` } : {}),
        },
        { label: 'Notas, accesorios y ajustes', state: 'pending' },
      ],
    };
  }

  // Nothing in progress: the transfer ended (or there never was one).
  const merged = snapshot.merged;
  if (merged) {
    const sum = merged.phoneWorkouts + merged.accountWorkouts;
    return {
      phase: 'done',
      title: 'Listo',
      lead: `Juntamos los dos: ${merged.phoneWorkouts} ${plural(merged.phoneWorkouts)} de este teléfono y ${merged.accountWorkouts} de tu cuenta. Ahora tenés ${sum}.`,
      merged: true,
      rows: [
        { label: 'Rutinas', state: 'done' },
        { label: 'Entrenos', state: 'done', value: String(sum) },
        { label: 'Notas, accesorios y ajustes', state: 'done', check: true },
      ],
      note: 'Si los dos teléfonos tenían la misma rutina, queda una sola. Si tenían ajustes distintos, gana el más reciente.',
    };
  }
  if (seenTotal > 0) {
    return {
      phase: 'done',
      title: 'Listo',
      lead: `${seenTotal} ${plural(seenTotal)} en tu cuenta. Desde ahora se respaldan solos.`,
      merged: false,
      rows: [
        { label: 'Rutinas', state: 'done' },
        { label: 'Entrenos', state: 'done', value: String(seenTotal) },
        { label: 'Notas, accesorios y ajustes', state: 'done', check: true },
      ],
    };
  }
  return { phase: 'nothing' };
}

/** The most workouts a snapshot says are in this transfer (for the final "N entrenos en tu cuenta"). */
export function transferTotal(snapshot: TransferSnapshot): number {
  return Math.max(snapshot.firstUpload?.total ?? 0, snapshot.bootstrap?.total ?? 0);
}

/**
 * Whether Hoy already looked, in this app process, for a transfer left half done. A module flag, not
 * state: leaving A4 with "Ir a Hoy" mounts Hoy again and must not send them back.
 */
export const transferResume = { checked: false };
