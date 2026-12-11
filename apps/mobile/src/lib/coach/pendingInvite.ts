/**
 * The invite code a student typed or tapped before having a session. It lives only in memory: the
 * account flow (A2, A3, A4) passes through several routes, and the last one (A4) takes the person
 * back to the invite (design/S12 P3 «sin cuenta»). Without a code nothing changes in that flow.
 */
let pending: string | null = null;

export const pendingInvite = {
  get: (): string | null => pending,
  set: (code: string): void => {
    pending = code;
  },
  clear: (): void => {
    pending = null;
  },
};
