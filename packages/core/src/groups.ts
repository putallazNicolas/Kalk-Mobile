import type { GroupKind, ID } from './contracts';

/** "superset" with 2 members, "circuit" with 3 or more (S8 SS-1a). Derived, never stored. */
export function groupKind(size: number): GroupKind {
  return size >= 3 ? 'circuit' : 'superset';
}

/** A, B, … Z, AA, AB, … for the 0-based position of a group in its day or workout. */
export function groupLetter(index: number): string {
  let rest = Math.max(0, Math.floor(index));
  let letter = '';
  do {
    letter = String.fromCharCode(65 + (rest % 26)) + letter;
    rest = Math.floor(rest / 26) - 1;
  } while (rest >= 0);
  return letter;
}

export interface GroupLabelInfo {
  groupId: ID;
  /** "A", "B"… by the order of the groups in the day or workout. */
  letter: string;
  kind: GroupKind;
  /** Every member, in order (A1, A2…), skipped ones included so labels stay stable. */
  memberIds: ID[];
  /** "A1", "A2"… by member id. */
  memberLabels: Record<ID, string>;
}

/**
 * Letters, numbers and kind of the groups of a day or workout (S8 §2: calculated, never stored).
 * Works with planned and workout exercises alike. Groups come in the order of their first member;
 * groups without members and members of unknown groups are left out. The front never re-derives
 * any of this.
 */
export function groupLabels(
  exercises: { id: ID; groupId?: ID; order: number }[],
  groups: { id: ID }[],
): GroupLabelInfo[] {
  const known = new Set(groups.map((g) => g.id));
  const members = new Map<ID, { id: ID; order: number }[]>();
  for (const e of [...exercises].sort((a, b) => a.order - b.order)) {
    if (e.groupId === undefined || !known.has(e.groupId)) continue;
    members.set(e.groupId, [...(members.get(e.groupId) ?? []), e]);
  }
  return [...members.entries()].map(([groupId, list], index) => {
    const letter = groupLetter(index);
    return {
      groupId,
      letter,
      kind: groupKind(list.length),
      memberIds: list.map((m) => m.id),
      memberLabels: Object.fromEntries(list.map((m, i) => [m.id, `${letter}${i + 1}`])),
    };
  });
}
