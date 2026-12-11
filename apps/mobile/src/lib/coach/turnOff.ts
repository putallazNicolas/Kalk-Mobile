import type { CoachClient } from '@gym/core';

import { inviteView } from './inviteFormat';

export type TurnOffCheck =
  | { ok: true }
  | { ok: false; reason: 'offline' }
  | { ok: false; reason: 'busy'; students: number; pending: number };

/**
 * Coach mode goes off only with no linked students and no pending invites (design/S12). The server
 * is the source of truth, so without signal it cannot be checked; without a session there is
 * nothing that could be linked.
 */
export async function canTurnOffCoachMode(
  client: Pick<CoachClient, 'listLinks' | 'listInvites'>,
  nowMs: number = Date.now(),
): Promise<TurnOffCheck> {
  const [links, invites] = await Promise.all([client.listLinks(), client.listInvites()]);
  if (!links.ok && links.reason === 'unauthorized') return { ok: true };
  if (!links.ok || !invites.ok) return { ok: false, reason: 'offline' };
  const students = links.value.asCoach.length;
  const pending = invites.value.invites.filter((i) => inviteView(i, nowMs) === 'pending').length;
  return students === 0 && pending === 0
    ? { ok: true }
    : { ok: false, reason: 'busy', students, pending };
}

/** "Tenés 2 alumnos y 1 invitación pendiente." */
export function busyMessage(students: number, pending: number): string {
  const parts: string[] = [];
  if (students > 0)
    parts.push(`${students} ${students === 1 ? 'alumno vinculado' : 'alumnos vinculados'}`);
  if (pending > 0)
    parts.push(`${pending} ${pending === 1 ? 'invitación pendiente' : 'invitaciones pendientes'}`);
  return `Tenés ${parts.join(' y ')}. Para apagar el modo profe no tienen que quedar alumnos ni invitaciones pendientes: cancelá las invitaciones y desvinculá a tus alumnos primero.`;
}
