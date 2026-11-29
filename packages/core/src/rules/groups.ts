/**
 * Backend-agnostic rules of supersets and circuits (design/S8 §2). One engine drives both the
 * planned groups (routine day) and the workout groups, in both repository implementations, so the
 * rules cannot drift between them. Everything here is storage-free: a small adapter reads and
 * writes the rows.
 */
import {
  DEFAULT_REST_BETWEEN_EXERCISES_SECONDS,
  DEFAULT_REST_BETWEEN_ROUNDS_SECONDS,
  MAX_GROUP_SIZE,
  MIN_GROUP_SIZE,
  NotFoundError,
  ValidationError,
  type GroupRests,
  type ID,
  type NewWorkoutExerciseInput,
  type NewWorkoutGroupInput,
  type WorkoutGroup,
} from '../contracts';
import { assertRestSeconds } from '../plan';
import { newId } from '../utils';

/** What a group needs to know about a member (a planned or a workout exercise). */
export interface GroupItem {
  id: ID;
  groupId?: ID;
  order: number;
}

/** The common shape of PlannedGroup and WorkoutGroup. */
export interface GroupRow extends GroupRests {
  id: ID;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Rests of a group: each value 0..MAX_REST_SECONDS in REST_STEP_SECONDS steps; absent = `base`. */
export function groupRests(
  input: Partial<GroupRests> | undefined,
  base: GroupRests = {
    restBetweenExercisesSeconds: DEFAULT_REST_BETWEEN_EXERCISES_SECONDS,
    restBetweenRoundsSeconds: DEFAULT_REST_BETWEEN_ROUNDS_SECONDS,
  },
): GroupRests {
  return {
    restBetweenExercisesSeconds:
      assertRestSeconds(input?.restBetweenExercisesSeconds) ?? base.restBetweenExercisesSeconds,
    restBetweenRoundsSeconds:
      assertRestSeconds(input?.restBetweenRoundsSeconds) ?? base.restBetweenRoundsSeconds,
  };
}

function assertGroupSize(count: number): void {
  if (count < MIN_GROUP_SIZE || count > MAX_GROUP_SIZE) {
    throw new ValidationError(
      `a group needs between ${MIN_GROUP_SIZE} and ${MAX_GROUP_SIZE} exercises`,
    );
  }
}

function withoutGroup<T extends GroupItem>(item: T): T {
  const copy = { ...item };
  delete copy.groupId;
  return copy;
}

/** True when the sorted positions are consecutive. */
function isRun(positions: number[]): boolean {
  return positions.every((p, i) => i === 0 || p === (positions[i - 1] ?? 0) + 1);
}

/**
 * The groups as they are READ (S8 §5, V2 sync: "mínimo dos" and "miembros seguidos" are applied
 * on read, so a strange merge never yields an impossible state). `items` must be sorted by
 * `order`. A group that is deleted, has fewer than 2 members or whose members are not contiguous
 * is read as dissolved: its members come back without `groupId`. Groups are returned in the
 * order of their first member.
 */
export function resolveGroups<I extends GroupItem, G extends GroupRow>(
  items: I[],
  groups: G[],
): { items: I[]; groups: G[] } {
  const live = new Map(groups.filter((g) => g.deletedAt === undefined).map((g) => [g.id, g]));
  const positions = new Map<ID, number[]>();
  items.forEach((item, i) => {
    if (item.groupId === undefined || !live.has(item.groupId)) return;
    positions.set(item.groupId, [...(positions.get(item.groupId) ?? []), i]);
  });
  const valid: G[] = [];
  for (const [id, at] of positions) {
    const group = live.get(id);
    if (group && at.length >= MIN_GROUP_SIZE && isRun(at)) valid.push(group);
  }
  const validIds = new Set(valid.map((g) => g.id));
  return {
    items: items.map((item) =>
      item.groupId !== undefined && !validIds.has(item.groupId) ? withoutGroup(item) : item,
    ),
    groups: valid,
  };
}

/** Throws unless `orderedIds` keeps every live group contiguous (↑/↓ moves the whole block). */
export function assertReorderKeepsGroups<I extends GroupItem, G extends GroupRow>(
  items: I[],
  groups: G[],
  orderedIds: ID[],
): void {
  const resolved = resolveGroups(items, groups);
  const position = new Map(orderedIds.map((id, i) => [id, i]));
  for (const group of resolved.groups) {
    const at = resolved.items
      .filter((i) => i.groupId === group.id)
      .map((i) => position.get(i.id) ?? -1)
      .sort((a, b) => a - b);
    if (!isRun(at)) throw new ValidationError('the new order would split a group');
  }
}

/**
 * Where an exercise inserted at `at` really goes: never inside a group (it would split it), so
 * an index in the middle of a group moves to just after its last member.
 */
export function insertionPointOutsideGroups<I extends GroupItem>(items: I[], at: number): number {
  let point = at;
  for (;;) {
    const before = items[point - 1];
    const after = items[point];
    if (before?.groupId === undefined || before.groupId !== after?.groupId) return point;
    point += 1;
  }
}

type Layout = { id: ID; groupId?: ID }[];

/** Members (sorted by order) are moved together to the position of the first one. */
function gather<I extends GroupItem>(items: I[], members: I[], groupId: ID): Layout {
  const memberIds = new Set(members.map((m) => m.id));
  const layout: Layout = [];
  let placed = false;
  for (const item of items) {
    if (!memberIds.has(item.id)) {
      layout.push({ id: item.id, groupId: item.groupId });
    } else if (!placed) {
      placed = true;
      for (const m of members) layout.push({ id: m.id, groupId });
    }
  }
  return layout;
}

/** What the engine needs from a backend, for one kind of group (planned or workout). */
export interface GroupAdapter<I extends GroupItem, G extends GroupRow> {
  /** Throws NotFoundError when the day / workout does not exist. */
  assertParent(parentId: ID): Promise<void>;
  /** Throws NotFoundError. */
  getItem(id: ID): Promise<I>;
  parentOfItem(item: I): ID;
  /** Any state, tombstones included. Throws NotFoundError. */
  getGroup(id: ID): Promise<G>;
  parentOfGroup(group: G): ID;
  /** Sorted by `order`. */
  itemsOf(parentId: ID): Promise<I[]>;
  /** Every row of the parent, tombstones included. */
  groupsOf(parentId: ID): Promise<G[]>;
  newGroup(parentId: ID, rests: GroupRests, at: string): G;
  insertGroup(group: G): Promise<void>;
  saveGroup(group: G): Promise<void>;
  /** Rewrites `order` (0..n-1 by position) and `groupId` of every item. */
  writeLayout(parentId: ID, layout: Layout): Promise<void>;
  touch(parentId: ID): Promise<void>;
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  now(): string;
}

export interface GroupOps<I extends GroupItem, G extends GroupRow> {
  create(parentId: ID, itemIds: ID[], rests?: Partial<GroupRests>): Promise<G>;
  update(groupId: ID, patch: Partial<GroupRests>): Promise<G>;
  addTo(groupId: ID, itemIds: ID[]): Promise<G>;
  removeFrom(itemId: ID): Promise<void>;
  remove(groupId: ID): Promise<void>;
  restore(groupId: ID, itemIds: ID[]): Promise<G>;
  /** Call after an item row was deleted and the rest renumbered: dissolves a group left with 1. */
  afterItemRemoved(parentId: ID, removed: I): Promise<void>;
}

export function createGroupOps<I extends GroupItem, G extends GroupRow>(
  a: GroupAdapter<I, G>,
  label: string,
  parentLabel: string,
): GroupOps<I, G> {
  const view = async (parentId: ID) =>
    resolveGroups(await a.itemsOf(parentId), await a.groupsOf(parentId));

  const liveGroup = async (groupId: ID): Promise<G> => {
    const group = await a.getGroup(groupId);
    if (group.deletedAt !== undefined) throw new NotFoundError(label, groupId);
    return group;
  };

  const tombstone = (group: G): G => {
    const at = a.now();
    return { ...group, updatedAt: at, deletedAt: at };
  };

  /** The given items, which must be ungrouped and belong to `parentId` (sorted by order). */
  const ungroupedMembers = async (parentId: ID, items: I[], ids: ID[]): Promise<I[]> => {
    if (new Set(ids).size !== ids.length) throw new ValidationError('duplicate exercise ids');
    const byId = new Map(items.map((i) => [i.id, i]));
    const members: I[] = [];
    for (const id of ids) {
      const item = await a.getItem(id);
      if (a.parentOfItem(item) !== parentId) {
        throw new ValidationError(`exercise ${id} is not in the same ${parentLabel}`);
      }
      const current = byId.get(id) ?? item;
      if (current.groupId !== undefined) {
        throw new ValidationError(`exercise ${id} is already in a group`);
      }
      members.push(current);
    }
    return members.sort((x, y) => x.order - y.order);
  };

  return {
    async create(parentId, itemIds, rests) {
      await a.assertParent(parentId);
      const resolved = groupRests(rests);
      assertGroupSize(itemIds.length);
      return a.transaction(async () => {
        const { items } = await view(parentId);
        const members = await ungroupedMembers(parentId, items, itemIds);
        const group = a.newGroup(parentId, resolved, a.now());
        await a.insertGroup(group);
        await a.writeLayout(parentId, gather(items, members, group.id));
        await a.touch(parentId);
        return group;
      });
    },

    async update(groupId, patch) {
      const group = await liveGroup(groupId);
      const next: G = { ...group, ...groupRests(patch, group), updatedAt: a.now() };
      await a.transaction(async () => {
        await a.saveGroup(next);
        await a.touch(a.parentOfGroup(group));
      });
      return next;
    },

    async addTo(groupId, itemIds) {
      const group = await liveGroup(groupId);
      const parentId = a.parentOfGroup(group);
      return a.transaction(async () => {
        const { items, groups } = await view(parentId);
        if (!groups.some((g) => g.id === groupId)) throw new NotFoundError(label, groupId);
        const current = items.filter((i) => i.groupId === groupId);
        assertGroupSize(current.length + itemIds.length);
        const added = await ungroupedMembers(parentId, items, itemIds);
        const addedIds = new Set(added.map((m) => m.id));
        const rest = items.filter((i) => !addedIds.has(i.id));
        let last = -1;
        rest.forEach((item, i) => {
          if (item.groupId === groupId) last = i;
        });
        const layout: Layout = [
          ...rest.slice(0, last + 1).map((i) => ({ id: i.id, groupId: i.groupId })),
          ...added.map((m) => ({ id: m.id, groupId })),
          ...rest.slice(last + 1).map((i) => ({ id: i.id, groupId: i.groupId })),
        ];
        const next: G = { ...group, updatedAt: a.now() };
        await a.saveGroup(next);
        await a.writeLayout(parentId, layout);
        await a.touch(parentId);
        return next;
      });
    },

    async removeFrom(itemId) {
      const item = await a.getItem(itemId);
      const parentId = a.parentOfItem(item);
      await a.transaction(async () => {
        const { items } = await view(parentId);
        const groupId = items.find((i) => i.id === itemId)?.groupId;
        if (groupId === undefined) throw new ValidationError('the exercise is not in a group');
        const rest = items.filter((i) => i.id !== itemId);
        let last = -1;
        rest.forEach((member, i) => {
          if (member.groupId === groupId) last = i;
        });
        const dissolve = rest.filter((i) => i.groupId === groupId).length < MIN_GROUP_SIZE;
        const keep = (i: I) => ({
          id: i.id,
          groupId: dissolve && i.groupId === groupId ? undefined : i.groupId,
        });
        await a.writeLayout(parentId, [
          ...rest.slice(0, last + 1).map(keep),
          { id: itemId, groupId: undefined },
          ...rest.slice(last + 1).map(keep),
        ]);
        const group = await a.getGroup(groupId);
        await a.saveGroup(dissolve ? tombstone(group) : { ...group, updatedAt: a.now() });
        await a.touch(parentId);
      });
    },

    async remove(groupId) {
      const group = await a.getGroup(groupId);
      if (group.deletedAt !== undefined) return;
      const parentId = a.parentOfGroup(group);
      await a.transaction(async () => {
        const items = await a.itemsOf(parentId);
        await a.writeLayout(
          parentId,
          items.map((i) => ({ id: i.id, groupId: i.groupId === groupId ? undefined : i.groupId })),
        );
        await a.saveGroup(tombstone(group));
        await a.touch(parentId);
      });
    },

    async restore(groupId, itemIds) {
      const group = await a.getGroup(groupId);
      if (group.deletedAt === undefined) throw new ValidationError('the group is not deleted');
      const parentId = a.parentOfGroup(group);
      assertGroupSize(itemIds.length);
      return a.transaction(async () => {
        const { items } = await view(parentId);
        const members = await ungroupedMembers(parentId, items, itemIds);
        const next: G = { ...group, updatedAt: a.now() };
        delete next.deletedAt;
        await a.saveGroup(next);
        await a.writeLayout(parentId, gather(items, members, groupId));
        await a.touch(parentId);
        return next;
      });
    },

    async afterItemRemoved(parentId, removed) {
      const groupId = removed.groupId;
      if (groupId === undefined) return;
      const items = await a.itemsOf(parentId);
      if (items.filter((i) => i.groupId === groupId).length >= MIN_GROUP_SIZE) return;
      let group: G;
      try {
        group = await a.getGroup(groupId);
      } catch (error) {
        if (error instanceof NotFoundError) return;
        throw error;
      }
      if (group.deletedAt !== undefined) return;
      await a.writeLayout(
        parentId,
        items.map((i) => ({ id: i.id, groupId: i.groupId === groupId ? undefined : i.groupId })),
      );
      await a.saveGroup(tombstone(group));
    },
  };
}

/**
 * Groups of a new workout (NewWorkoutInput.groups + groupIndex): each one needs 2..MAX_GROUP_SIZE
 * contiguous members. Returns the rows and the group id of each exercise (by its index).
 */
export function buildWorkoutGroups(
  workoutId: ID,
  groups: NewWorkoutGroupInput[] | undefined,
  exercises: Pick<NewWorkoutExerciseInput, 'groupIndex'>[],
  at: string,
): { rows: WorkoutGroup[]; groupIdOf: (exerciseIndex: number) => ID | undefined } {
  const inputs = groups ?? [];
  const members = inputs.map((): number[] => []);
  exercises.forEach((e, i) => {
    if (e.groupIndex === undefined) return;
    const bucket = Number.isInteger(e.groupIndex) ? members[e.groupIndex] : undefined;
    if (!bucket) throw new ValidationError(`groupIndex ${String(e.groupIndex)} has no group`);
    bucket.push(i);
  });
  const rows = inputs.map((input, g): WorkoutGroup => {
    const positions = members[g] ?? [];
    assertGroupSize(positions.length);
    if (!isRun(positions)) throw new ValidationError('the members of a group must be contiguous');
    return {
      id: newId(),
      workoutId,
      ...(input.plannedGroupId !== undefined ? { plannedGroupId: input.plannedGroupId } : {}),
      ...groupRests(input),
      createdAt: at,
      updatedAt: at,
    };
  });
  return {
    rows,
    groupIdOf: (i) => {
      const index = exercises[i]?.groupIndex;
      return index === undefined ? undefined : rows[index]?.id;
    },
  };
}
