import {
  LOCAL_USER_ID,
  MAX_ACCESSORIES_PER_EXERCISE,
  NotFoundError,
  ValidationError,
  type Accessory,
  type AccessoryRepo,
  type ID,
} from '../contracts';
import { assertAccessoryName, assertExerciseWritable, cloneAccessory } from '../rules';
import { newId } from '../utils';
import { accessoryLinkKey, type MemoryContext } from './state';

export function createAccessoryRepo({ state, now }: MemoryContext): AccessoryRepo {
  const all = (): Accessory[] => [...state.accessories.values()].sort((a, b) => a.order - b.order);
  /** A live (not soft-deleted) accessory: the only kind that can be edited or deleted. */
  const getLive = (id: ID): Accessory => {
    const found = state.accessories.get(id);
    if (!found || found.deletedAt !== undefined) throw new NotFoundError('Accessory', id);
    return found;
  };
  const getExercise = (id: ID) => {
    const found = state.exercises.get(id);
    if (!found) throw new NotFoundError('Exercise', id);
    return found;
  };
  const rowsOf = (exerciseId: ID) =>
    [...state.exerciseAccessories.values()]
      .filter((r) => r.exerciseId === exerciseId)
      .sort((a, b) => a.order - b.order);

  return {
    async list(options) {
      return all()
        .filter((a) => options?.includeDeleted || a.deletedAt === undefined)
        .map(cloneAccessory);
    },

    async create(input) {
      const name = assertAccessoryName(input.name, all());
      const at = now();
      const accessory: Accessory = {
        id: newId(),
        name,
        isCustom: true,
        isVisible: true,
        order: all().reduce((max, a) => Math.max(max, a.order + 1), 0),
        defaultPatterns: [],
        createdAt: at,
        updatedAt: at,
        ownerId: LOCAL_USER_ID,
        createdBy: LOCAL_USER_ID,
      };
      state.accessories.set(accessory.id, accessory);
      return cloneAccessory(accessory);
    },

    async update(id, patch) {
      const current = getLive(id);
      let name = current.name;
      if (patch.name !== undefined) {
        if (!current.isCustom) throw new ValidationError('catalog accessories cannot be renamed');
        name = assertAccessoryName(patch.name, all(), id);
      }
      const next: Accessory = {
        ...current,
        name,
        isVisible: patch.isVisible ?? current.isVisible,
        updatedAt: now(),
      };
      state.accessories.set(id, next);
      return cloneAccessory(next);
    },

    async delete(id) {
      const current = getLive(id);
      if (!current.isCustom) throw new ValidationError('catalog accessories cannot be deleted');
      const at = now();
      state.accessories.set(id, { ...current, deletedAt: at, updatedAt: at });
    },

    async getExerciseAccessories(exerciseId) {
      getExercise(exerciseId);
      return rowsOf(exerciseId).map((r) => ({ ...r }));
    },

    async setExerciseAccessories(exerciseId, accessoryIds) {
      const exercise = assertExerciseWritable(getExercise(exerciseId));
      const ids = [...new Set(accessoryIds)];
      if (ids.length > MAX_ACCESSORIES_PER_EXERCISE) {
        throw new ValidationError(
          `an exercise shows at most ${MAX_ACCESSORIES_PER_EXERCISE} accessories`,
        );
      }
      for (const id of ids) getLive(id);
      const at = now();
      for (const row of rowsOf(exerciseId)) {
        state.exerciseAccessories.delete(accessoryLinkKey(exerciseId, row.accessoryId));
      }
      ids.forEach((accessoryId, order) => {
        state.exerciseAccessories.set(accessoryLinkKey(exerciseId, accessoryId), {
          exerciseId,
          accessoryId,
          order,
          updatedAt: at,
        });
      });
      state.exercises.set(exerciseId, { ...exercise, accessoriesChosen: true, updatedAt: at });
      return rowsOf(exerciseId).map((r) => ({ ...r }));
    },

    async resetExerciseAccessories(exerciseId) {
      const exercise = assertExerciseWritable(getExercise(exerciseId));
      for (const row of rowsOf(exerciseId)) {
        state.exerciseAccessories.delete(accessoryLinkKey(exerciseId, row.accessoryId));
      }
      const next = { ...exercise, updatedAt: now() };
      delete next.accessoriesChosen;
      state.exercises.set(exerciseId, next);
    },
  };
}
