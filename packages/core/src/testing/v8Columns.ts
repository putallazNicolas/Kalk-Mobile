/**
 * Test helper: rows as they were before migration v8 (drops the columns it added). It also drops
 * the author columns v10 added (routines.authorName, exercises.authorId): old rows have neither.
 */
export function withoutV8Columns(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(
    ({ authorId: _authorId, authorName: _authorName, weekId: _weekId, ...rest }) => rest,
  );
}

/** Test helper: workout rows as they were before migration v9 (drops onlyInAccount). */
export function withoutV9Columns(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(({ onlyInAccount: _onlyInAccount, ...rest }) => rest);
}
