/** Test helper: rows as they were before migration v8 (drops the columns it added). */
export function withoutV8Columns(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(({ authorId: _authorId, weekId: _weekId, ...rest }) => rest);
}
