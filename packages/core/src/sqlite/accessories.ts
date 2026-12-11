import {
  LOCAL_USER_ID,
  MAX_ACCESSORIES_PER_EXERCISE,
  NotFoundError,
  ValidationError,
  type Accessory,
  type AccessoryRepo,
  type ID,
} from '../contracts';
import { assertAccessoryName, assertExerciseWritable } from '../rules';
import { newId } from '../utils';
import type { SqliteContext } from './context';
import { inTransaction } from './driver';
import {
  ACCESSORIES,
  EXERCISE_ACCESSORIES,
  insertRow,
  selectAll,
  selectById,
  updateRow,
} from './tables';

export function createAccessoryRepo({ db, now }: SqliteContext): AccessoryRepo {
  const all = (): Promise<Accessory[]> => selectAll(db, ACCESSORIES, '', [], '"order", rowid');
  /** A live (not soft-deleted) accessory: the only kind that can be edited or deleted. */
  const getLive = async (id: ID): Promise<Accessory> => {
    const found = await selectById(db, ACCESSORIES, id);
    if (!found || found.deletedAt !== undefined) throw new NotFoundError('Accessory', id);
    return found;
  };
  const assertExercise = async (id: ID): Promise<void> => {
    if ((await db.first('SELECT 1 AS one FROM exercises WHERE "id" = ?', [id])) === null) {
      throw new NotFoundError('Exercise', id);
    }
  };
  /** V3: a coach's exercise cannot change which accessories it shows. */
  const assertExerciseEditable = async (id: ID): Promise<void> => {
    const row = await db.first<{ id: string; ownerId: string; authorId: string | null }>(
      'SELECT "id", "ownerId", "authorId" FROM exercises WHERE "id" = ?',
      [id],
    );
    if (row === null) throw new NotFoundError('Exercise', id);
    assertExerciseWritable({
      id: row.id,
      ownerId: row.ownerId,
      authorId: row.authorId ?? undefined,
    });
  };
  const rowsOf = (exerciseId: ID) =>
    selectAll(db, EXERCISE_ACCESSORIES, '"exerciseId" = ?', [exerciseId], '"order", rowid');

  return {
    async list(options) {
      return selectAll(
        db,
        ACCESSORIES,
        options?.includeDeleted ? '' : '"deletedAt" IS NULL',
        [],
        '"order", rowid',
      );
    },

    async create(input) {
      const existing = await all();
      const name = assertAccessoryName(input.name, existing);
      const at = now();
      const accessory: Accessory = {
        id: newId(),
        name,
        isCustom: true,
        isVisible: true,
        order: existing.reduce((max, a) => Math.max(max, a.order + 1), 0),
        defaultPatterns: [],
        createdAt: at,
        updatedAt: at,
        ownerId: LOCAL_USER_ID,
        createdBy: LOCAL_USER_ID,
      };
      await insertRow(db, ACCESSORIES, accessory);
      return accessory;
    },

    async update(id, patch) {
      const current = await getLive(id);
      let name = current.name;
      if (patch.name !== undefined) {
        if (!current.isCustom) throw new ValidationError('catalog accessories cannot be renamed');
        name = assertAccessoryName(patch.name, await all(), id);
      }
      const next: Accessory = {
        ...current,
        name,
        isVisible: patch.isVisible ?? current.isVisible,
        updatedAt: now(),
      };
      await updateRow(db, ACCESSORIES, next);
      return next;
    },

    async delete(id) {
      const current = await getLive(id);
      if (!current.isCustom) throw new ValidationError('catalog accessories cannot be deleted');
      const at = now();
      await updateRow(db, ACCESSORIES, { ...current, deletedAt: at, updatedAt: at });
    },

    async getExerciseAccessories(exerciseId) {
      await assertExercise(exerciseId);
      return rowsOf(exerciseId);
    },

    async setExerciseAccessories(exerciseId, accessoryIds) {
      await assertExerciseEditable(exerciseId);
      const ids = [...new Set(accessoryIds)];
      if (ids.length > MAX_ACCESSORIES_PER_EXERCISE) {
        throw new ValidationError(
          `an exercise shows at most ${MAX_ACCESSORIES_PER_EXERCISE} accessories`,
        );
      }
      for (const id of ids) await getLive(id);
      const at = now();
      await inTransaction(db, async () => {
        await db.run('DELETE FROM exercise_accessory WHERE "exerciseId" = ?', [exerciseId]);
        for (const [order, accessoryId] of ids.entries()) {
          await insertRow(db, EXERCISE_ACCESSORIES, {
            exerciseId,
            accessoryId,
            order,
            updatedAt: at,
          });
        }
        await db.run(
          'UPDATE exercises SET "accessoriesChosen" = 1, "updatedAt" = ? WHERE "id" = ?',
          [at, exerciseId],
        );
      });
      return rowsOf(exerciseId);
    },

    async resetExerciseAccessories(exerciseId) {
      await assertExerciseEditable(exerciseId);
      await inTransaction(db, async () => {
        await db.run('DELETE FROM exercise_accessory WHERE "exerciseId" = ?', [exerciseId]);
        await db.run(
          'UPDATE exercises SET "accessoriesChosen" = NULL, "updatedAt" = ? WHERE "id" = ?',
          [now(), exerciseId],
        );
      });
    },
  };
}
